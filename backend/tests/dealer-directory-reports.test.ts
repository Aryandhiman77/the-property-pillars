import assert from "node:assert/strict";
import {randomInt, randomUUID} from "node:crypto";
import {test} from "node:test";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma as db} from "../src/database/prisma.js";
import {dealerQuery, dealerFacets, matchesDealer, type DealerRow} from "../src/workspace/dealer-directory.js";
import {publicReportInput} from "../src/workspace/public-reports.js";
import {readDealerSearch} from "../../frontend/src/features/home/dealer-search-params.js";

test("dealer facets reflect matching records, exclude their own selection and count minimum experience", () => {
  const row = (id: string, overrides: Partial<DealerRow> = {}): DealerRow => ({id, name: id, representative: id, about: "", logo: null,
    aliases: [id], countries: ["IN"], states: ["Haryana"], cities: ["Ambala"], localities: ["Sector 3"],
    specializations: [], propertyTypes: ["APARTMENT"], intents: ["SALE"], propertyCount: 1,
    featured: false, verified: false, rera: false, yearsExperience: undefined,
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...overrides});
  const rows = [row("One", {yearsExperience: 5, verified: true}), row("Two", {yearsExperience: 10, featured: true}),
    row("Three", {countries: ["US"], cities: ["Boston"], states: [], localities: [], propertyCount: 0})];
  const facets = dealerFacets(rows, dealerQuery.parse({country: "IN", verification: "VERIFIED"}));
  assert.deepEqual(facets.city, ["Ambala"]);
  assert.deepEqual(facets._counts.verification, {VERIFIED: 1, UNVERIFIED: 1});
  const all = dealerFacets(rows, dealerQuery.parse({}));
  assert.deepEqual(all._counts.experience, {"5": 2, "10": 1});
  assert.equal(all.specialization, undefined);
  assert(matchesDealer(rows[0]!, dealerQuery.parse({country: "IN", city: "ambala", propertyType: "Flat", intent: "SALE"})));
  assert(!matchesDealer(rows[2]!, dealerQuery.parse({experience: 1})));
  assert(!matchesDealer(rows[1]!, dealerQuery.parse({verification: "VERIFIED"})));
  const selected = dealerQuery.parse({city: ["Ambala", "Boston"], propertyType: ["Flat", "VILLA"]});
  assert(matchesDealer(rows[0]!, selected)); assert(matchesDealer(rows[2]!, selected));
  assert(!matchesDealer(rows[2]!, dealerQuery.parse({city: ["Ambala", "Boston"], intent: ["RENT", "LEASE"]})));
  assert.deepEqual(dealerFacets(rows, selected)._counts.city, {Ambala: 2, Boston: 1});
  const restored = new URLSearchParams(readDealerSearch({country: "IN", city: ["Ambala", "Boston"], locality: ["Sector 3", "Sector 4"], intent: ["SALE", "RENT"]}));
  assert.deepEqual(restored.getAll("city"), ["Ambala", "Boston"]);
  assert.deepEqual(restored.getAll("locality"), ["Sector 3", "Sector 4"]);
  assert.deepEqual(restored.getAll("intent"), ["SALE", "RENT"]);
  assert(!restored.has("country"));
});

test("public report input requires an actual target and does not collect phone or email", () => {
  const base = {target: "materials", id: "material-1", reason: "OTHER", details: "Incorrect item", requestId: randomUUID()};
  assert(publicReportInput.safeParse(base).success);
  for (const patch of [{id: undefined}, {phone: "+919876543210"}, {email: "test@example.invalid"}, {target: "private"}, {details: ""}])
    assert(!publicReportInput.safeParse({...base, ...patch}).success);
  assert(publicReportInput.safeParse({...base, target: "site", id: undefined}).success);
});

test("public dealer directory and reports use actual visibility, tenant boundaries and private admin records", {skip: process.env.RUN_DEALER_DIRECTORY_CHECK !== "1"}, async () => {
  assert(["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant = await db.tenant.create({data: {name: "Temporary dealer directory and report checks"}});
  const previousTenant = env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID = tenant.id;
  try {
    const dealer = async (name: string, verification: "NOT_SUBMITTED" | "VERIFIED" | "SUSPENDED", published: boolean) => {
      const user = await db.user.create({data: {tenantId: tenant.id, fullName: name, role: "DEALER", passwordHash: "test-only",
        email: randomUUID() + "@example.invalid", phone: "+9198" + randomInt(10000000, 99999999)}});
      await db.domainProfile.create({data: {userId: user.id, role: "DEALER", verification,
        dealerProfile: {create: {agencyName: name + " agency", yearsExperience: 5}}}});
      const draft = await db.workspaceItem.create({data: {tenantId: tenant.id, ownerId: user.id, collection: "DEALER_PROFILES", title: name, status: "DRAFT", data: {}}});
      if (published) await db.workspaceItem.create({data: {tenantId: tenant.id, ownerId: user.id, collection: "PROPERTIES", title: name + " property", status: "PUBLISHED", publicAt: new Date(), data: {countryCode: "IN", city: "Ambala", propertyType: "FLAT", listingIntent: "SALE"}}});
      return {user, draft};
    };
    const normal = await dealer("Normal", "NOT_SUBMITTED", true);
    const verified = await dealer("Verified", "VERIFIED", false);
    const privateAccount = await dealer("Private", "NOT_SUBMITTED", false);
    const suspended = await dealer("Suspended", "SUSPENDED", true);
    const response = await request(app).get("/api/v1/public/dealers/search").expect(200);
    assert.equal(response.body.data.total, 2);
    assert.deepEqual(new Set(response.body.data.items.map((i: {id: string}) => i.id)), new Set([normal.user.id, verified.user.id]));
    const json = JSON.stringify(response.body.data);
    assert(!json.includes(normal.user.email!)); assert(!json.includes(normal.user.phone!));
    assert(!json.includes(privateAccount.user.id)); assert(!json.includes(suspended.user.id));
    const first = await request(app).get("/api/v1/public/dealers/search?limit=1&page=1&sort=name").expect(200);
    const second = await request(app).get("/api/v1/public/dealers/search?limit=1&page=2&sort=name").expect(200);
    assert.notEqual(first.body.data.items[0].id, second.body.data.items[0].id);
    const filtered = await request(app).get("/api/v1/public/dealers/search?verification=VERIFIED").expect(200);
    assert.equal(filtered.body.data.total, 1);
    await request(app).get("/api/v1/public/listing-profiles/" + verified.user.id).expect(200);
    assert.equal((await db.workspaceItem.findUniqueOrThrow({where: {id: normal.draft.id}})).status, "DRAFT");
    for (const [target, collection] of [["materials", "MATERIAL_PRODUCTS"], ["jobs", "JOBS"], ["professionals", "SERVICE_PROFILES"], ["workers", "WORKER_PROFILES"]] as const) {
      const item = await db.workspaceItem.create({data: {tenantId: tenant.id, ownerId: normal.user.id, collection, title: "Report target", status: target === "workers" ? "AVAILABLE" : "PUBLISHED", publicAt: new Date(), data: {}}});
      const body = {target, id: item.id, reason: "SUSPICIOUS", details: "Please review this record", requestId: randomUUID()};
      const sent = await request(app).post("/api/v1/public/reports").send(body).expect(201);
      const replay = await request(app).post("/api/v1/public/reports").send(body).expect(200);
      assert.equal(replay.body.data.exists, true); assert.equal(replay.body.data.report.id, sent.body.data.report.id);
      const saved = await db.workspaceItem.findUniqueOrThrow({where: {id: sent.body.data.report.id}});
      assert.equal(saved.collection, "GRIEVANCES"); assert.equal(saved.parentId, item.id); assert.equal(saved.publicAt, null);
      assert(!JSON.stringify(saved.data).includes("phone"));
    }
    await request(app).post("/api/v1/public/reports").send({target: "advertisers", id: verified.user.id, reason: "INCORRECT_DETAILS", requestId: randomUUID()}).expect(201);
    await request(app).post("/api/v1/public/reports").send({target: "advertisers", id: privateAccount.user.id, reason: "INCORRECT_DETAILS", requestId: randomUUID()}).expect(404);
    await request(app).post("/api/v1/public/reports").send({target: "materials", id: normal.draft.id, reason: "INCORRECT_DETAILS", requestId: randomUUID()}).expect(404);
    await request(app).post("/api/v1/public/reports").send({target: "site", reason: "OTHER", details: "Website issue", requestId: randomUUID()}).expect(201);
  } finally {
    env.PUBLIC_TENANT_ID = previousTenant;
    await db.workspaceEvent.deleteMany({where: {tenantId: tenant.id}});
    await db.workspaceItem.deleteMany({where: {tenantId: tenant.id}});
    await db.tenant.delete({where: {id: tenant.id}});
  }
});
