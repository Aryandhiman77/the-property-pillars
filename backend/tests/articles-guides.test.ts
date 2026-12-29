import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {articleTopics, articleGuideCollections, setArticleGuideCollection} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {articleSchema} from "../src/articles/schema.js";
import {sessionService} from "../src/services/session.service.js";

test("five primary topic identities survive; seven optional guide collections preserve unrelated tags", () => {
  assert.deepEqual(articleTopics, ["NEWS", "TAX_LEGAL", "HELP_GUIDES", "INVESTMENT", "LOANS"]);
  assert.equal(articleGuideCollections.length, 7);
  const tags = ["Historic local advice", "Tax law"];
  const selected = setArticleGuideCollection(tags, "BUYING_GUIDES", true);
  assert.deepEqual(tags, ["Historic local advice", "Tax law"]);
  assert.deepEqual(selected, [...tags, "Buying Guides"]);
  assert.deepEqual(setArticleGuideCollection(selected, "BUYING_GUIDES", true), selected);
  assert.deepEqual(setArticleGuideCollection(selected, "BUYING_GUIDES", false), tags);
  const article = {title: "Existing editorial title", coverImage: "/api/v1/uploads/" + "a".repeat(64) + ".webp", imageAlt: "Cover photograph", bodyHtml: "<p>Existing property article body.</p>", tags};
  for (const topic of articleTopics) assert.equal(articleSchema.parse({...article, topic}).topic, topic);
  assert.throws(() => articleSchema.parse({...article, bodyHtml: "<p>&nbsp;</p>"}));
});

test("article lists, navigation and URLs respect publication, tenancy, pagination and existing slug edits", {skip: process.env.RUN_ARTICLES_CHECK !== "1", timeout: 60000}, async () => {
  assert(["localhost", "127.0.0.1", "::1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant = await prisma.tenant.create({data: {name: "Section 14 isolated article checks"}});
  const foreign = await prisma.tenant.create({data: {name: "Section 14 unrelated article tenant"}});
  const previous = env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID = tenant.id;
  try {
    const base = {tenantId: tenant.id, title: "Isolated editorial test record", summary: "Test fixture only", coverImage: "/api/v1/uploads/" + "a".repeat(64) + ".webp", imageAlt: "Test cover", bodyHtml: "<p>Isolated article body.</p>", tags: [] as string[], socialLinks: [], readMinutes: 1};
    const make = (slug: string, change: Record<string, unknown> = {}) => prisma.article.create({data: {...base, slug, status: "PUBLISHED", publishedAt: new Date(Date.now() - 3600000), ...change} as never});
    for (let index = 0; index < 15; index++) await make("news-fixture-" + index, {topic: "NEWS", tags: index < 2 ? ["Buying Guides"] : [], publishedAt: new Date(Date.now() - index * 1000 - 1000)});
    await make("tax-guide-fixture", {topic: "TAX_LEGAL", tags: ["Buying Guides", "Historic tag"]});
    await make("construction-guide-fixture", {topic: "HELP_GUIDES", tags: ["Construction Guides"]});
    await make("loan-guide-fixture", {topic: "LOANS"});
    await make("market-guide-fixture", {topic: "INVESTMENT", tags: ["Market Insights"]});
    await make("facets", {topic: "NEWS"}); // A new endpoint must not reserve an existing article slug.
    const draft = await make("saved-draft-slug", {status: "DRAFT", topic: "HELP_GUIDES", tags: ["Selling Guides", "Historic tag"]});
    await make("archived-fixture", {status: "ARCHIVED", tags: ["Selling Guides"]});
    await make("private-fixture", {publishedAt: null, tags: ["Selling Guides"]});
    await make("future-fixture", {publishedAt: new Date(Date.now() + 86400000), tags: ["Selling Guides"]});
    await make("foreign-fixture", {tenantId: foreign.id, tags: ["Selling Guides"]});
    const get = async (query: Record<string, string> = {}) => (await request(app).get("/api/v1/public/articles").query({locale: "en", ...query}).expect(200)).body.data;
    const first = await get(), second = await get({page: "2"});
    assert.equal(first.total, 20); assert.equal(first.items.length, 12); assert.equal(second.items.length, 8);
    assert.equal(new Set([...first.items, ...second.items].map((item: {id: string}) => item.id)).size, 20);
    assert.equal((await get({tag: "Buying Guides"})).total, 3);
    assert.equal((await get({topic: "TAX_LEGAL", tag: "Buying Guides"})).total, 1);
    assert.equal((await request(app).get("/api/v1/public/articles/facets").expect(200)).body.data.article.slug, "facets");
    const facets = (await request(app).get("/api/v1/public/articles/navigation/facets").expect(200)).body.data;
    assert.equal(facets.topics.find((item: {topic: string}) => item.topic === "NEWS").count, 16);
    assert.equal(facets.collections.find((item: {code: string}) => item.code === "BUYING_GUIDES").count, 3);
    assert.equal(facets.collections.find((item: {code: string}) => item.code === "SELLING_GUIDES").count, 0);
    const tax = (await request(app).get("/api/v1/public/articles/navigation/facets?topic=TAX_LEGAL").expect(200)).body.data;
    assert.equal(tax.collections.find((item: {code: string}) => item.code === "BUYING_GUIDES").count, 1);
    for (const slug of [draft.slug, "archived-fixture", "private-fixture", "future-fixture", "foreign-fixture"]) {
      await request(app).get("/api/v1/public/articles/" + slug).expect(404);
      await request(app).get("/api/v1/public/articles/" + slug + "/next").expect(404);
    }
    const detail = (await request(app).get("/api/v1/public/articles/tax-guide-fixture").expect(200)).body.data;
    assert.equal(detail.article.slug, "tax-guide-fixture");
    assert(detail.related.every((item: {slug: string}) => !["future-fixture", "foreign-fixture", "saved-draft-slug"].includes(item.slug)));
    const admin = await prisma.user.create({data: {tenantId: tenant.id, role: "ADMIN", fullName: "Isolated article editor", passwordHash: "fixture"}});
    const session = await sessionService.issue({tenantId: tenant.id, userId: admin.id, role: "ADMIN", passwordHash: "fixture"});
    const edited = (await request(app).patch("/api/v1/workspace/articles/" + draft.id).set("Origin", env.allowedOrigins[0]!).set("Cookie", env.SESSION_COOKIE_NAME + "=" + session.token).send({title: "Edited draft title preserves its URL"}).expect(200)).body.data;
    assert.equal(edited.slug, draft.slug); assert.deepEqual(edited.tags, draft.tags); assert.equal(edited.topic, draft.topic); assert.equal(edited.status, "DRAFT");
    await request(app).post("/api/v1/workspace/articles").set("Origin", env.allowedOrigins[0]!).send({}).expect(401);
    await prisma.tenant.update({where: {id: tenant.id}, data: {isDemo: true}});
    assert.equal((await get()).total, 0);
    assert((await request(app).get("/api/v1/public/articles/navigation/facets").expect(200)).body.data.topics.every((item: {count: number}) => item.count === 0));
  } finally {
    env.PUBLIC_TENANT_ID = previous;
    await prisma.article.deleteMany({where: {tenantId: {in: [tenant.id, foreign.id]}}});
    await prisma.tenant.deleteMany({where: {id: {in: [tenant.id, foreign.id]}}});
    await prisma.$disconnect();
  }
});
