import assert from "node:assert/strict";
import {test} from "node:test";
import {randomBytes} from "node:crypto";
import {mkdir, rm, writeFile} from "node:fs/promises";
import {join} from "node:path";
import request from "supertest";
import sharp from "sharp";
import {materialPublicationStatuses, workspaceSubmissionStatuses} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma as db} from "../src/database/prisma.js";
import {sessionService} from "../src/services/session.service.js";
import {collectionConfigs} from "../src/workspace/config.js";
import {contentModerationProvider} from "../src/workspace/moderation-provider.js";
import {uploadDirectory} from "../src/uploads/images.js";

test("vendors control material publication without an admin review transition", () => {
  assert.equal(workspaceSubmissionStatuses.materialProducts, "PUBLISHED");
  for (const status of materialPublicationStatuses) {
    const next = collectionConfigs.materialProducts.ownerTransitions?.[status] ?? [];
    for (const target of materialPublicationStatuses) if (target !== status) assert(next.includes(target));
    assert(!next.includes("PENDING_REVIEW"));
  }
  assert(!collectionConfigs.materialProducts.ownerTransitions?.SUSPENDED?.includes("PUBLISHED"));
});

test("a vendor can publish, edit, pause and restock materials directly; invalid content never goes live", {
  skip: process.env.RUN_MATERIAL_PUBLICATION_CHECK !== "1",
}, async t => {
  assert(["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant = await db.tenant.create({data: {name: "Temporary direct material publication check"}});
  const previousTenant = env.PUBLIC_TENANT_ID;
  const filename = randomBytes(32).toString("hex") + ".webp";
  const file = join(uploadDirectory, filename);
  env.PUBLIC_TENANT_ID = tenant.id;
  const check = t.mock.method(contentModerationProvider, "check", async () => []);
  try {
    const vendor = await db.user.create({data: {tenantId: tenant.id, role: "VENDOR", fullName: "Test Material Vendor", passwordHash: "test-only"}});
    const issued = await sessionService.issue({tenantId: tenant.id, userId: vendor.id, role: "VENDOR", passwordHash: "test-only"});
    const cookie = env.SESSION_COOKIE_NAME + "=" + issued.token;
    await mkdir(uploadDirectory, {recursive: true});
    await sharp({create: {width: 80, height: 80, channels: 3, background: "#999999"}}).webp().toFile(file);
    await writeFile(file + ".json", JSON.stringify({tenantId: tenant.id, userId: vendor.id, purpose: "materialProducts:mediaUrls"}));
    const endpoint = "/api/v1/workspace/materialProducts";
    const payload = {title: "Construction material sample", description: "Construction material supplied in sealed packaging for building work.", status: "PUBLISHED", data: {
      category: "OTHER", unit: "PIECE", brand: "Test Supply", minimumOrderQuantity: 1,
      pricingType: "FIXED", indicativePrice: 100, currency: "INR", availabilityStatus: "IN_STOCK", mediaUrls: ["/api/v1/uploads/" + filename],
    }};
    const post = (body: Record<string,unknown>) => request(app).post(endpoint).set("Cookie", cookie).send(body);
    const patch = (id: string, body: Record<string,unknown>) => request(app).patch(endpoint + "/" + id).set("Cookie", cookie).send(body);
    const published = (await post(payload).expect(201)).body.data;
    assert.equal(published.status, "PUBLISHED"); assert(published.canEditContent);
    assert(published.allowedNextStatuses.includes("PAUSED")); assert(!published.allowedNextStatuses.includes("PENDING_REVIEW"));
    assert((await db.workspaceItem.findUniqueOrThrow({where: {id: published.id}})).publicAt);
    assert((await db.materialProduct.findUniqueOrThrow({where: {id: published.id}})).vendorProfileId);
    const publicRecord = await request(app).get("/api/v1/public/materials?item=" + published.id).expect(200);
    assert(JSON.stringify(publicRecord.body.data).includes(published.id));

    await patch(published.id, {data: {brand: ""}}).expect(422);
    const edited = (await patch(published.id, {title: "Updated construction material", data: {indicativePrice: 120}}).expect(200)).body.data;
    assert.equal(edited.status, "PUBLISHED"); assert.equal(edited.data.indicativePrice, 120);
    const beforeChecks = check.mock.callCount();
    await patch(published.id, {title: "online casino bonus"}).expect(422);
    assert.equal((await db.workspaceItem.findUniqueOrThrow({where: {id: published.id}})).title, edited.title);
    assert(check.mock.callCount() >= beforeChecks);
    const paused = (await patch(published.id, {status: "PAUSED"}).expect(200)).body.data;
    assert.equal(paused.status, "PAUSED");
    assert.equal((await db.workspaceItem.findUniqueOrThrow({where: {id: published.id}})).publicAt, null);
    const hidden = await request(app).get("/api/v1/public/materials?item=" + published.id).expect(200);
    assert(!JSON.stringify(hidden.body.data).includes(published.id));
    const outOfStock = (await patch(published.id, {status: "OUT_OF_STOCK"}).expect(200)).body.data;
    assert.equal(outOfStock.data.availabilityStatus, "OUT_OF_STOCK"); assert(outOfStock.canEditContent);
    assert.equal((await patch(published.id, {title: "Out of stock material"}).expect(200)).body.data.status, "OUT_OF_STOCK");
    const restocked = (await patch(published.id, {status: "PUBLISHED"}).expect(200)).body.data;
    assert.equal(restocked.data.availabilityStatus, "IN_STOCK");
    const draft = (await post({title: "Unfinished material draft", status: "DRAFT", data: {}}).expect(201)).body.data;
    assert.equal(draft.status, "DRAFT"); await patch(draft.id, {status: "PUBLISHED"}).expect(422);
    assert.equal((await post({...payload, status: "OUT_OF_STOCK"}).expect(201)).body.data.data.availabilityStatus, "OUT_OF_STOCK");
    await post({...payload, status: "PENDING_REVIEW"}).expect(400);
    await db.workspaceItem.update({where: {id: published.id}, data: {status: "SUSPENDED", publicAt: null}});
    await patch(published.id, {status: "PUBLISHED"}).expect(409);
    assert(check.mock.callCount() > 0);
  } finally {
    env.PUBLIC_TENANT_ID = previousTenant;
    await db.workspaceEvent.deleteMany({where: {tenantId: tenant.id}});
    await db.materialProduct.deleteMany({where: {tenantId: tenant.id}});
    await db.workspaceItem.deleteMany({where: {tenantId: tenant.id}});
    await db.domainProfile.deleteMany({where: {user: {tenantId: tenant.id}}});
    await db.productSpecificationDefinition.deleteMany({where: {tenantId: tenant.id}});
    await db.masterItem.updateMany({where: {tenantId: tenant.id}, data: {parentId: null}});
    await db.masterItem.deleteMany({where: {tenantId: tenant.id}});
    await db.tenant.delete({where: {id: tenant.id}});
    await Promise.all([rm(file, {force: true}), rm(file + ".json", {force: true})]);
  }
});
