import assert from "node:assert/strict";
import {test} from "node:test";
import {randomInt, randomUUID} from "node:crypto";
import request from "supertest";
import type {UserRole} from "@prisma/client";
import {inquiryStatuses} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma as db} from "../src/database/prisma.js";
import {sessionService} from "../src/services/session.service.js";
import {collectionConfigs} from "../src/workspace/config.js";
import {enquiryEmailContent, deliverPropertyEnquiryEmails} from "../src/workspace/property-enquiry-email.js";

test("all enquiry dashboards share pending and completion statuses; RFQ/quote creation is retired", () => {
  for (const key of ["propertyInquiries", "serviceInquiries", "loanInquiries"] as const) {
    const config = collectionConfigs[key];
    assert.equal(config.initialStatus, "PENDING");
    assert.deepEqual(config.statuses, [...inquiryStatuses]);
    assert(!config.ownerTransitions?.PENDING?.includes("ACCEPTED"));
    assert(config.targetTransitions?.PENDING?.includes("ACCEPTED"));
    assert(config.targetTransitions?.NEW?.includes("SOLD"));
  }
  for (const key of ["materialRfqs", "materialQuotes"] as const) {
    assert.deepEqual(collectionConfigs[key].visibleRoles, []);
    assert.deepEqual(collectionConfigs[key].createRoles, []);
  }
});

test("material enquiry email uses the product, selected vendor and dashboard link; failures retry", async () => {
  const sent: any[] = [], updates: any[] = [], restore: (() => void)[] = [];
  const stub = (object: any, key: string, value: any) => {
    const original = object[key]; object[key] = value; restore.push(() => {object[key] = original;});
  };
  const enquiry = {collection: "SERVICE_INQUIRIES", title: "Cement bags", status: "PENDING",
    data: {materialProductId: "cement-1", fullName: "Customer", phone: "+919876543210", message: "20 bags delivered to Sector 3"},
    targetUser: {email: "selected-vendor@example.invalid", status: "ACTIVE"}};
  assert.equal(enquiryEmailContent(enquiry, "https://example.invalid/en/dashboard").subject, "New material enquiry");
  try {
    stub(db, "$queryRaw", async () => [{enquiryId: "material-enquiry-test", attempts: 1, locale: "en"}]);
    stub(db.workspaceItem, "findUnique", async () => enquiry);
    stub(db.propertyEnquiryEmail, "updateMany", async (args: any) => {updates.push(args); return {count: 1};});
    const smtp = {from: "test@example.invalid", transport: {sendMail: async (mail: any) => {sent.push(mail);}}} as any;
    await deliverPropertyEnquiryEmails(smtp);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, enquiry.targetUser.email);
    assert.equal(sent[0].subject, "New material enquiry");
    assert(sent[0].text.includes("20 bags"));
    assert(sent[0].text.includes("view=serviceInquiries"));
    assert(sent[0].text.includes("lead=material-enquiry-test"));
    assert(updates[0].data.sentAt instanceof Date);
    smtp.transport.sendMail = async () => {throw new Error("Controlled delivery failure");};
    await deliverPropertyEnquiryEmails(smtp);
    assert(updates[1].data.nextAttempt instanceof Date);
    assert.equal(updates[1].data.sentAt, undefined);
  } finally {restore.reverse().forEach(fn => fn());}
});

test("specific material enquiry is private, idempotent, notifies its vendor and unlocks one completed-purchase review", {skip: process.env.RUN_MATERIAL_INQUIRY_CHECK !== "1"}, async () => {
  assert(["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant = await db.tenant.create({data: {name: "Temporary material enquiry validation"}});
  const previousTenant = env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID = tenant.id;
  try {
    async function user(role: UserRole) {
      const u = await db.user.create({data: {tenantId: tenant.id, role, fullName: "Test " + role,
        phone: "+9198" + randomInt(10000000, 99999999), phoneVerifiedAt: new Date(),
        email: randomUUID() + "@example.invalid", passwordHash: "test-only"}});
      const session = await sessionService.issue({tenantId: tenant.id, userId: u.id, role, passwordHash: "test-only"});
      return {...u, cookie: env.SESSION_COOKIE_NAME + "=" + session.token};
    }
    const buyer = await user("BUYER"), vendor = await user("VENDOR"), otherVendor = await user("VENDOR"), stranger = await user("BUYER");
    const product = await db.workspaceItem.create({data: {tenantId: tenant.id, ownerId: vendor.id, collection: "MATERIAL_PRODUCTS",
      status: "PUBLISHED", publicAt: new Date(), title: "Cement bags", data: {category: "CEMENT", unit: "BAG", city: "Ambala"}}});
    const payload = {title: product.title, requestId: randomUUID(), locale: "en", data: {materialProductId: product.id,
      fullName: buyer.fullName, phone: buyer.phone, message: "20 bags, delivery to Sector 3", consentAccepted: true}};
    const contactPath = "/api/v1/public/materials/" + product.id + "/contact";
    await request(app).get(contactPath).expect(401);
    await request(app).get(contactPath).set("Cookie", buyer.cookie).expect(404);
    const create = () => request(app).post("/api/v1/workspace/serviceInquiries").set("Cookie", buyer.cookie).send(payload);
    const created = (await create().expect(201)).body.data;
    assert.equal(created.status, "PENDING");
    assert.equal(created.phone, vendor.phone);
    assert.equal((await request(app).get(contactPath).set("Cookie", buyer.cookie).expect(200)).body.data.phone, vendor.phone);
    await request(app).get(contactPath).set("Cookie", stranger.cookie).expect(404);
    const customPhone = "+919812345678";
    await db.workspaceItem.update({where:{id:product.id},data:{data:{...(product.data as object),photoEnquiryPhone:customPhone}}});
    assert.equal((await request(app).get(contactPath).set("Cookie", buyer.cookie).expect(200)).body.data.phone,customPhone);
    await db.workspaceItem.update({where:{id:product.id},data:{data:product.data!}});
    assert.equal((await create().expect(201)).body.data.id, created.id);
    const saved = await db.workspaceItem.findUniqueOrThrow({where: {id: created.id}, include: {enquiryEmail: true}});
    assert.equal(saved.parentId, product.id);
    assert.equal(saved.targetUserId, vendor.id);
    assert.equal(saved.ownerId, buyer.id);
    assert(saved.enquiryEmail);
    assert.equal(await db.propertyEnquiryEmail.count({where: {enquiryId: saved.id}}), 1);
    const dashboard = (await request(app).get("/api/v1/workspace").set("Cookie", vendor.cookie).expect(200)).body.data;
    assert(!dashboard.collections.some((c: any) => ["materialQuotes", "materialRfqs"].includes(c.key)));
    assert(dashboard.collections.find((c: any) => c.key === "serviceInquiries").items.some((i: any) => i.id === saved.id));
    const path = "/api/v1/workspace/serviceInquiries/" + saved.id;
    await request(app).get(path).set("Cookie", otherVendor.cookie).expect(404);
    await request(app).get(path).set("Cookie", stranger.cookie).expect(404);
    await request(app).patch(path).set("Cookie", buyer.cookie).send({status: "ACCEPTED"}).expect(409);
    const notification = (await request(app).get("/api/v1/workspace/notifications").set("Cookie", vendor.cookie).expect(200)).body.data;
    assert.equal(notification.entries.filter((e: any) => e.itemId === saved.id && e.action === "CREATED").length, 1);
    const otherInbox = (await request(app).get("/api/v1/workspace/notifications").set("Cookie", otherVendor.cookie).expect(200)).body.data;
    assert(!otherInbox.entries.some((e: any) => e.itemId === saved.id));
    const endpoint = "/api/v1/public/listing-profiles/" + vendor.id + "/reviews";
    const review = {inquiryId: saved.id, stars: 5, title: "Good material supply", body: "The requested cement was supplied as agreed."};
    await request(app).post(endpoint).send(review).expect(401);
    await request(app).post(endpoint).set("Cookie", buyer.cookie).send(review).expect(403);
    await request(app).patch(path).set("Cookie", vendor.cookie).send({status: "ACCEPTED"}).expect(200);
    await request(app).post(endpoint).set("Cookie", buyer.cookie).send(review).expect(201);
    await request(app).post(endpoint).set("Cookie", buyer.cookie).send({...review, stars: 4}).expect(201);
    assert.equal(await db.advertiserReview.count({where: {tenantId: tenant.id, advertiserId: vendor.id, reviewerId: buyer.id}}), 1);
    const reviews = (await request(app).get(endpoint).expect(200)).body.data;
    assert.equal(reviews.reviewCount, 1); assert.equal(reviews.rating, 4);
    assert.equal(reviews.items[0].body, review.body);
    await request(app).post(endpoint).set("Cookie", stranger.cookie).send(review).expect(403);
    await request(app).patch(path).set("Cookie", vendor.cookie).send({status: "SOLD"}).expect(200);
    const peerLead = await db.workspaceItem.create({data: {tenantId: tenant.id, ownerId: otherVendor.id, targetUserId: vendor.id,
      parentId: product.id, collection: "SERVICE_INQUIRIES", status: "ACCEPTED", title: product.title, data: {materialProductId: product.id}}});
    await request(app).post(endpoint).set("Cookie", otherVendor.cookie).send({...review, inquiryId: peerLead.id}).expect(403);
    await request(app).post("/api/v1/workspace/serviceInquiries").set("Cookie", vendor.cookie).send({...payload, requestId: randomUUID()}).expect(422);
    await request(app).post("/api/v1/workspace/serviceInquiries").set("Cookie", buyer.cookie).send({...payload, requestId: randomUUID(), data: {...payload.data, materialProductId: "missing-product"}}).expect(404);
    await request(app).post("/api/v1/workspace/materialRfqs").set("Cookie", buyer.cookie).send({title: "Retired form", data: {}}).expect(403);
    await request(app).post("/api/v1/workspace/materialQuotes").set("Cookie", vendor.cookie).send({title: "Retired quote", data: {}}).expect(403);
  } finally {
    env.PUBLIC_TENANT_ID = previousTenant;
    await db.workspaceEvent.deleteMany({where: {tenantId: tenant.id}});
    await db.advertiserReview.deleteMany({where: {tenantId: tenant.id}});
    await db.workspaceItem.deleteMany({where: {tenantId: tenant.id}});
    await db.tenant.delete({where: {id: tenant.id}});
  }
});
