import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma as db } from "../src/database/prisma.js";
import { sessionService } from "../src/services/session.service.js";
test(
  "SSE notifications enforce session scope, total unread count and real mark-all-read",
  { skip: process.env.RUN_NOTIFICATION_SSE !== "1" },
  async () => {
    assert(
      ["localhost", "127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname),
    );
    const tenant = await db.tenant.create({
        data: { name: "Isolated SSE notification fixture" },
      }),
      server = createServer(app);
    try {
      const buyer = await db.user.create({
          data: {
            tenantId: tenant.id,
            role: "BUYER",
            fullName: "Notification fixture",
            passwordHash: "isolated-fixture",
          },
        }),
        other = await db.user.create({
          data: {
            tenantId: tenant.id,
            role: "DEALER",
            fullName: "Other fixture",
            passwordHash: "isolated-fixture",
          },
        });
      const own = await db.workspaceItem.create({
          data: {
            tenantId: tenant.id,
            ownerId: buyer.id,
            targetUserId: other.id,
            collection: "SERVICE_INQUIRIES",
            status: "PENDING",
            title: "Fixture enquiry",
            data: {},
          },
        }),
        hidden = await db.workspaceItem.create({
          data: {
            tenantId: tenant.id,
            ownerId: other.id,
            collection: "SERVICE_INQUIRIES",
            status: "PENDING",
            title: "Private other enquiry",
            data: {},
          },
        });
      await db.workspaceEvent.createMany({
        data: Array.from({ length: 12 }, () => ({
          tenantId: tenant.id,
          itemId: own.id,
          actorId: other.id,
          action: "STATUS_CHANGED",
          toStatus: "ACCEPTED",
        })),
      });
      const secret = await db.workspaceEvent.create({
        data: {
          tenantId: tenant.id,
          itemId: hidden.id,
          actorId: buyer.id,
          action: "STATUS_CHANGED",
          toStatus: "ACCEPTED",
        },
      });
      const issued = await sessionService.issue({
          tenantId: tenant.id,
          userId: buyer.id,
          role: buyer.role,
          passwordHash: buyer.passwordHash!,
        }),
        cookie = env.SESSION_COOKIE_NAME + "=" + issued.token;
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      assert(address && typeof address !== "string");
      const base =
        "http://127.0.0.1:" + address.port + "/api/v1/workspace/notifications";
      const headers = { Cookie: cookie, Origin: env.allowedOrigins[0]! };
      assert.equal((await fetch(base + "/stream")).status, 401);
      const first = await fetch(base + "?unread=1", { headers }).then((r) =>
        r.json(),
      );
      assert.equal(first.data.unreadCount, 12);
      assert.equal(first.data.entries.length, 10);
      const stream = await fetch(base + "/stream", {
        headers,
        signal: AbortSignal.timeout(30000),
      });
      assert.equal(stream.status, 200);
      assert.match(stream.headers.get("content-type")!, /text\/event-stream/);
      const reader = stream.body!.getReader();
      let text = "";
      while (!text.includes("\n\n")) {
        const chunk = await reader.read();
        assert(!chunk.done);
        text += new TextDecoder().decode(chunk.value);
      }
      const data = JSON.parse(text.split("data: ")[1].split("\n")[0]);
      assert.equal(data.unreadCount, 12);
      assert(data.entries.every((row: { id: string }) => row.id !== secret.id));
      await db.workspaceEvent.create({
        data: {
          tenantId: tenant.id,
          itemId: own.id,
          actorId: other.id,
          action: "STATUS_CHANGED",
          toStatus: "ACCEPTED",
        },
      });
      let next = "";
      while (!next.includes("data: ")) {
        const chunk = await reader.read();
        assert(!chunk.done);
        next += new TextDecoder().decode(chunk.value);
      }
      assert.equal(
        JSON.parse(next.split("data: ")[1].split("\n")[0]).unreadCount,
        13,
      );
      await reader.cancel();
      const marked = await fetch(base + "/read-all", {
        method: "PATCH",
        headers,
      }).then((r) => r.json());
      assert.equal(marked.data.count, 13);
      assert.equal(
        (await fetch(base, { headers }).then((r) => r.json())).data.unreadCount,
        0,
      );
      assert.equal(
        await db.workspaceNotificationRead.count({
          where: { eventId: secret.id },
        }),
        0,
      );
      const forbidden = await fetch(base + "/" + secret.id + "/read", {
        method: "PATCH",
        headers,
      });
      assert.equal(forbidden.status, 404);
    } finally {
      server.closeAllConnections();
      if (server.listening)
        await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.workspaceItem.deleteMany({ where: { tenantId: tenant.id } });
      await db.tenant.delete({ where: { id: tenant.id } });
      await db.$disconnect();
    }
  },
);
