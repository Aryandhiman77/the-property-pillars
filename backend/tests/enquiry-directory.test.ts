import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/database/prisma.js";
import { env } from "../src/config/env.js";
import { sessionService } from "../src/services/session.service.js";

test(
  "enquiry directory separates directions, categories and pages without leaking another account",
  { skip: process.env.RUN_ENQUIRY_DIRECTORY_CHECK !== "1" },
  async () => {
    assert(
      ["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname),
    );
    const tenant = await prisma.tenant.create({
      data: { name: "Isolated enquiry directory check" },
    });
    try {
      const actor = async (role: "BUYER" | "VENDOR" | "DEALER") =>
        prisma.user.create({
          data: {
            tenantId: tenant.id,
            role,
            fullName: "Directory " + role,
            email: randomUUID() + "@example.invalid",
            passwordHash: "fixture",
          },
        });
      const buyer = await actor("BUYER"),
        vendor = await actor("VENDOR"),
        dealer = await actor("DEALER"),
        stranger = await actor("BUYER");
      const parent = await prisma.workspaceItem.create({
        data: {
          tenantId: tenant.id,
          ownerId: vendor.id,
          collection: "MATERIAL_PRODUCTS",
          title: "Fixture cement",
          status: "PUBLISHED",
          data: {},
        },
      });
      await prisma.workspaceItem.createMany({
        data: Array.from({ length: 105 }, (_, index) => ({
          tenantId: tenant.id,
          ownerId: buyer.id,
          targetUserId: vendor.id,
          parentId: parent.id,
          collection: "SERVICE_INQUIRIES" as const,
          title: "Cement request " + index,
          status: index % 2 ? "PENDING" : "SOLD",
          data: { message: "Bulk requirement" },
        })),
      });
      await prisma.workspaceItem.create({
        data: {
          tenantId: tenant.id,
          ownerId: vendor.id,
          targetUserId: dealer.id,
          collection: "PROPERTY_INQUIRIES",
          title: "Dealer profile request",
          status: "PENDING",
          data: {},
        },
      });
      await prisma.workspaceItem.create({
        data: {
          tenantId: tenant.id,
          ownerId: stranger.id,
          targetUserId: dealer.id,
          collection: "SERVICE_INQUIRIES",
          title: "Private unrelated request",
          status: "PENDING",
          data: { message: "Secret" },
        },
      });
      const issue = async (user: typeof buyer) =>
        env.SESSION_COOKIE_NAME +
        "=" +
        (
          await sessionService.issue({
            tenantId: tenant.id,
            userId: user.id,
            role: user.role,
            passwordHash: "fixture",
          })
        ).token;
      const cookie = await issue(vendor),
        buyerCookie = await issue(buyer);
      const get = (query: object, auth = cookie) =>
        request(app)
          .get("/api/v1/workspace/enquiries")
          .set("Cookie", auth)
          .query(query);
      const incoming = (await get({ direction: "INCOMING" }).expect(200)).body
        .data;
      assert.equal(incoming.total, 105);
      assert.equal(incoming.items.length, 20);
      assert.equal(incoming.categories[0].value, "MATERIALS");
      assert(
        incoming.items.every(
          (item: { counterparty: string; collectionKey: string }) =>
            item.counterparty === buyer.fullName &&
            item.collectionKey === "serviceInquiries",
        ),
      );
      const last = (await get({ direction: "INCOMING", page: 6 }).expect(200))
        .body.data;
      assert.equal(last.items.length, 5);
      assert(
        !last.items.some((item: { id: string }) =>
          incoming.items.some((first: { id: string }) => first.id === item.id),
        ),
      );
      assert.equal(
        (
          await get({
            direction: "INCOMING",
            category: "MATERIALS",
            status: "SOLD",
          }).expect(200)
        ).body.data.total,
        53,
      );
      assert.equal(
        (await get({ direction: "INCOMING", category: "DEALERS" }).expect(200))
          .body.data.total,
        0,
      );
      const sent = (await get({ direction: "MY_REQUESTS" }).expect(200)).body
        .data;
      assert.equal(sent.total, 1);
      assert.equal(sent.items[0].category, "DEALERS");
      assert.equal(sent.items[0].counterparty, dealer.fullName);
      assert.equal(
        (await get({ direction: "MY_REQUESTS", q: "unrelated" }).expect(200))
          .body.data.total,
        0,
      );
      assert.equal(
        (await get({ direction: "MY_REQUESTS" }, buyerCookie).expect(200)).body
          .data.total,
        105,
      );
      await get({ direction: "INVALID" }).expect(422);
      await request(app).get("/api/v1/workspace/enquiries").expect(401);
    } finally {
      await prisma.tenant.delete({ where: { id: tenant.id } });
    }
  },
);
