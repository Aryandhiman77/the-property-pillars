import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import type { AppRole } from "../src/types/auth.js";
type Actor = {
  id: string;
  cookie: string;
  sessionId: string;
  role: AppRole;
  profileId?: string;
};
const prefix = "/api/v1/skilled-worker-services",
  fix = (sequence = 1, offset = 0) => ({
    latitude: 30.35 + offset,
    longitude: 76.85,
    accuracy: 8,
    speed: 2,
    heading: 90,
    deviceAt: Date.now() + sequence,
    sequence,
  });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function socketOnce(
  socket: Socket,
  event: string,
  options: { signal: AbortSignal },
) {
  return new Promise<any[]>((resolve, reject) => {
    const abort = () => {
      socket.off(event, listener);
      reject(new Error("Socket event timed out"));
    };
    const listener = (...args: unknown[]) => {
      options.signal.removeEventListener("abort", abort);
      resolve(args);
    };
    socket.once(event, listener);
    options.signal.addEventListener("abort", abort, { once: true });
  });
}
test(
  "skilled service lifecycle, real Redis and Socket.IO privacy",
  {
    timeout: 600000,
    skip: process.env.RUN_SKILLED_SERVICE_INTEGRATION !== "1",
  },
  async (t) => {
    const { readFileSync } = await import("node:fs"),
      { parseEnv } = await import("node:util");
    process.env.DATABASE_URL ??= parseEnv(
      readFileSync(new URL("../../.env", import.meta.url), "utf8"),
    ).DATABASE_URL;
    process.env.NODE_ENV = "test";
    process.env.SMTP_HOST = "";
    process.env.SMTP_USER = "";
    process.env.SMTP_PASSWORD = "";
    process.env.SMTP_FROM = "";
    process.env.SERVICE_OTP_SECRET = randomBytes(32).toString("hex");
    process.env.REDIS_URL = "redis://127.0.0.1:56379";
    process.env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED = "true";
    const { env } = await import("../src/config/env.js");
    const { app } = await import("../src/app.js"),
      { prisma: db } = await import("../src/database/prisma.js"),
      { sessionService } = await import("../src/services/session.service.js");
    const { attachServiceSockets } =
        await import("../src/skilled-services/socket.js"),
      { serviceRedis, closeServiceRedis, pointKey, routeKey } =
        await import("../src/skilled-services/runtime.js"),
      { deliverServiceEvents } =
        await import("../src/skilled-services/delivery.js"),
      { recalculateRoute } =
        await import("../src/skilled-services/tracking.js"),
      { workerTravelChanged } =
        await import("../src/skilled-services/service.js");
    const origin = env.allowedOrigins[0]!;
    const target = new URL(env.DATABASE_URL);
    assert(["localhost", "127.0.0.1"].includes(target.hostname));
    assert.equal(target.port, "55433");
    const tenant = await db.tenant.create({
        data: {
          id: "skilled-test-" + randomUUID(),
          name: "Isolated service tests",
          isDemo: false,
        },
      }),
      priorTenant = env.PUBLIC_TENANT_ID;
    env.PUBLIC_TENANT_ID = tenant.id;
    const sockets: Socket[] = [],
      server = createServer(app),
      socketServer = await attachServiceSockets(server);
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as { port: number }).port;
    async function actor(role: AppRole): Promise<Actor> {
      const user = await db.user.create({
          data: {
            tenantId: tenant.id,
            role,
            fullName: "Fixture " + role,
            passwordHash: "service-fixture",
            email: null,
          },
        }),
        issued = await sessionService.issue({
          userId: user.id,
          tenantId: tenant.id,
          role,
          passwordHash: "service-fixture",
        });
      return {
        id: user.id,
        role,
        cookie: env.SESSION_COOKIE_NAME + "=" + issued.token,
        sessionId: issued.context.sessionId,
      };
    }
    async function worker(travel = true) {
      const a = await actor("BLUE_COLLAR_WORKER"),
        p = await db.domainProfile.create({
          data: {
            userId: a.id,
            role: a.role,
            verification: "VERIFIED",
            workerProfile: {
              create: {
                travel,
                rate: 1200,
                rateType: "Daily",
                currency: "INR",
                availability: "Available",
              },
            },
          },
        });
      a.profileId = p.id;
      await db.workspaceItem.create({
        data: {
          tenantId: tenant.id,
          collection: "WORKER_PROFILES",
          ownerId: a.id,
          status: "AVAILABLE",
          publicAt: new Date(),
          title: "Fixture worker listing",
          data: {
            trade: "Electrician",
            dailyRate: 1200,
            city: "Fixture City",
            publicContactConsent: true,
          },
        },
      });
      return a;
    }
    const buyer = await actor("BUYER"),
      other = await actor("OWNER"),
      admin = await actor("ADMIN"),
      w = await worker(),
      w2 = await worker();
    let counter = 0;
    const payload = (
      customer = buyer,
      assigned = w,
      mode = "INSTANT",
      workType = "Repair service " + ++counter,
    ) => ({
      workerId: assigned.id,
      idempotencyKey: randomUUID(),
      mode,
      workType,
      description:
        "Synthetic service requirement used only by automated tests.",
      contactName: "Fixture customer",
      contactPhone: "+19995550123",
      destinationAddress: "Fixture private address 123",
      city: "Fixture City",
      locality: "Fixture Locality",
      latitude: 30.36,
      longitude: 76.86,
      destinationConfirmed: true,
      shareAddressConsent: true,
      deviceLocation:fix(),
    });
    const post = (a: Actor, path: string, body: unknown = {}) =>
      request(app)
        .post(prefix + path)
        .set("Cookie", a.cookie)
        .set("Origin", origin)
        .send(body as Record<string, unknown>);
    const get = (a: Actor, path: string) =>
      request(app)
        .get(prefix + path)
        .set("Cookie", a.cookie);
    async function create(customer = buyer, assigned = w, mode = "INSTANT") {
      return (
        await post(customer, "/", payload(customer, assigned, mode)).expect(201)
      ).body.data;
    }
    async function accept(id: string, assigned = w) {
      return post(assigned, "/" + id + "/accept", {
        consent: true,
        publisherKey: randomUUID(),
        initialFix: fix(),
        transportMode: "DRIVE",
      });
    }
    async function reachArrivalRadius(id:string,assigned=w){
      const {locked,releaseArrivalOtp}=await import("../src/skilled-services/service.js");
      const session=await sessionService.resolve(decodeURIComponent(assigned.cookie.slice(env.SESSION_COOKIE_NAME.length+1)));
      assert(session);
      await db.$transaction(async tx=>{
        const service=await locked(tx,id,session);
        assert(service.latitude!==null&&service.longitude!==null);
        await releaseArrivalOtp(tx,service,{...fix(),latitude:service.latitude,longitude:service.longitude});
      });
    }
    async function socket(a: Actor) {
      const s = io(`http://127.0.0.1:${port}/services`, {
        path: "/api/v1/services/socket.io",
        transports: ["websocket"],
        reconnection: false,
        extraHeaders: { Cookie: a.cookie, Origin: origin },
      });
      sockets.push(s);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Socket connection timed out")),
          5000,
        );
        s.once("connect", () => {
          clearTimeout(timer);
          resolve(undefined);
        });
        s.once("connect_error", (error) => {
          clearTimeout(timer);
          reject(error);
        });
      });
      return s;
    }
    const ack = (s: Socket, event: string, value: unknown) =>
      new Promise<{
        ok: boolean;
        data?: any;
        error?: { code: string; message: string };
      }>((resolve, reject) => {
        s.timeout(5000).emit(
          event,
          value,
          (error: Error | null, response: any) =>
            error ? reject(error) : resolve(response),
        );
      });
    try {
      await t.test(
        "route corridor deviation is detected without deriving a fake ETA",
        async () => {
          const { deviatedFromRoute } =
            await import("../src/skilled-services/route-deviation.js");
          const encoded = {
            type: "LineString" as const,
            coordinates: [
              [-120.2, 38.5],
              [-120.95, 40.7],
              [-126.453, 43.252],
            ] as [number, number][],
          };
          assert.equal(
            deviatedFromRoute(
              { latitude: 38.5, longitude: -120.2, accuracy: 8 },
              encoded,
            ),
            false,
          );
          assert.equal(
            deviatedFromRoute(
              { latitude: 38.6, longitude: -120.2, accuracy: 8 },
              encoded,
            ),
            true,
          );
          assert.equal(
            deviatedFromRoute(
              { latitude: 38.5, longitude: -120.2, accuracy: 8 },
              { type: "LineString", coordinates: [] },
            ),
            false,
          );
        },
      );
      await t.test(
        "all eligible roles create requests; admin, workers and guests cannot",
        async () => {
          for (const role of [
            "BUYER",
            "OWNER",
            "DEALER",
            "BUILDER",
            "PROFESSIONAL",
            "VENDOR",
            "WHITE_COLLAR_SEEKER",
          ] as const) {
            const a = await actor(role),
              s = await create(a);
            assert.equal(s.status, "PENDING");
            assert.equal(s.requester.id, a.id);
            await post(a, "/" + s.id + "/cancel", {
              reason: "Fixture cleanup",
            }).expect(200);
          }
          await post(admin, "/", payload()).expect(403);
          await post(w, "/", payload()).expect(403);
          await request(app).post(prefix).send(payload()).expect(401);
        },
      );
      await t.test(
        "idempotency, unresolved duplicates, notification and enquiry privacy",
        async () => {
          const input = payload(),
            s = (await post(buyer, "/", input).expect(201)).body.data;
          assert.equal(
            (await post(buyer, "/", input).expect(200)).body.data.id,
            s.id,
          );
          const reused=await post(buyer, "/", {
            ...input,
            idempotencyKey: randomUUID(),
          }).expect(200);
          assert.equal(reused.body.data.id,s.id);
          await post(buyer, "/", {
            ...input,
            description: "Different requirement with same idempotency key",
          }).expect(409);
          const stored = await db.skilledWorkerService.findUniqueOrThrow({
            where: { id: s.id },
            include: { enquiry: true, deliveries: true },
          });
          assert.equal(stored.enquiry.collection, "SERVICE_INQUIRIES");
          assert.equal(stored.deliveries.length, 1);
          assert.equal(stored.deliveries[0]?.sendEmail, true);
          const workerView = (await get(w, "/" + s.id).expect(200)).body.data;
          assert.equal(workerView.destination, undefined);
          assert.doesNotMatch(
            JSON.stringify(workerView),
            /19995550123|Fixture private address|otpNonce|otpDigest/,
          );
          const notice = (
            await request(app)
              .get("/api/v1/workspace/notifications?unread=1")
              .set("Cookie", w.cookie)
              .expect(200)
          ).body.data.entries;
          assert(
            notice.some((n: { serviceId: string }) => n.serviceId === s.id),
          );
          await get(other, "/" + s.id).expect(404);
          await get(admin, "/" + s.id + "/tracking").expect(404);
          await get(w, "/" + s.id + "/completion-otp").expect(404);
          const adminView = (await get(admin, "/" + s.id).expect(200)).body
            .data;
          assert.equal(adminView.destination, undefined);
          assert.equal(adminView.permissions.otp, false);
          await request(app)
            .patch("/api/v1/workspace/serviceInquiries/" + s.id)
            .set("Cookie", admin.cookie)
            .send({ status: "COMPLETED" })
            .expect(409);
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "No longer needed",
          }).expect(200);
        },
      );
      await t.test(
        "destination confirmation and current worker travel setting are revalidated",
        async () => {
          await post(buyer, "/", {
            ...payload(),
            destinationConfirmed: false,
          }).expect(422);
          const s = await create();
          await post(w, "/" + s.id + "/accept", { consent: false }).expect(422);
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.status,
            "PENDING",
          );
          await db.$transaction(async (tx) => {
            await tx.workerProfile.update({
              where: { profileId: w.profileId! },
              data: { travel: false },
            });
            await workerTravelChanged(tx, w.profileId!, false, w.id);
          });
          await accept(s.id).then((r) => assert.equal(r.status, 409));
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.mode,
            "INSTANT",
          );
          await post(buyer, "/" + s.id + "/mode", {
            mode: "NORMAL",
            consent: true,
          }).expect(200);
          await post(w, "/" + s.id + "/accept", { consent: false }).expect(200);
          assert.equal(await (await serviceRedis()).get(pointKey(s.id)), null);
          await post(w, "/" + s.id + "/cancel", {
            reason: "Fixture cancelled normal service",
          }).expect(200);
          await db.workerProfile.update({
            where: { profileId: w.profileId! },
            data: { travel: true },
          });
        },
      );
      await t.test(
        "database constraint prevents simultaneous active instant acceptances",
        async () => {
          const first = await create(),
            second = await create(other);
          const results = await Promise.all([
            accept(first.id),
            accept(second.id),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
          const count = await db.skilledWorkerService.count({
            where: {
              workerId: w.id,
              status: { in: ["ACCEPTED", "EN_ROUTE", "ARRIVED"] },
              mode: "INSTANT",
            },
          });
          assert.equal(count, 1);
          for (const s of [first, second])
            await post(
              s.requester.id === buyer.id ? buyer : other,
              "/" + s.id + "/cancel",
              { reason: "Reset concurrency test" },
            ).expect(200);
        },
      );
      await t.test(
        "normal and instant bookings share one slot until verified OTP completion",
        async()=>{
          for(const modes of [["NORMAL","NORMAL"],["NORMAL","INSTANT"],["INSTANT","NORMAL"]]){
            const first=await create(buyer,w,modes[0]),second=await create(other,w,modes[1]);
            const results=await Promise.all([accept(first.id),accept(second.id)]);
            assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
            const active=results[0].status===200?first:second,blocked=active.id===first.id?second:first;
            assert.equal(await db.skilledWorkerService.count({where:{workerId:w.id,status:{in:["ACCEPTED","EN_ROUTE","ARRIVED"]}}}),1);
            await assert.rejects(db.skilledWorkerService.update({where:{id:blocked.id},data:{status:"ACCEPTED"}}),{code:"P2002"});
            assert.equal((await get(w,"/"+blocked.id)).body.data.permissions.accept,false);
            const listing=await db.workspaceItem.findFirstOrThrow({where:{tenantId:tenant.id,ownerId:w.id,collection:"WORKER_PROFILES"}});
            assert.equal(listing.status,"BUSY");assert.equal((listing.data as Record<string,unknown>).availableNow,false);
            const requester=active.requester.id===buyer.id?buyer:other;
            if(active.mode==="INSTANT")await reachArrivalRadius(active.id);
            await post(w,"/"+active.id+"/arrived").expect(200);
            const code=(await get(requester,"/"+active.id+"/completion-otp")).body.data.code;
            await post(w,"/"+active.id+"/complete",{code:code==="000000"?"111111":"000000"}).expect(422);
            assert.equal((await accept(blocked.id)).status,409);
            await post(w,"/"+active.id+"/complete",{code}).expect(200);
            assert.equal((await accept(blocked.id)).status,200);
            await post(w,"/"+blocked.id+"/cancel",{reason:"Reset mixed-mode concurrency fixture"}).expect(200);
          }
        },
      );
      await t.test(
        "real socket authentication and participant-only GPS delivery",
        async () => {
          const s = await create(),
            key = randomUUID();
          await post(w, "/" + s.id + "/accept", {
            consent: true,
            publisherKey: key,
            initialFix: fix(),
            transportMode: "DRIVE",
          }).expect(200);
          const customer = await socket(buyer),
            publisher = await socket(w),
            outsider = await socket(other);
          assert.equal(
            (await ack(customer, "service:subscribe", { serviceId: s.id })).ok,
            true,
          );
          assert.equal(
            (await ack(outsider, "service:subscribe", { serviceId: s.id })).ok,
            false,
          );
          const snapshot = (await get(w, "/" + s.id)).body.data;
          let leaked = 0;
          outsider.on("service:location:updated", () => leaked++);
          const incoming = socketOnce(customer, "service:location:updated", {
              signal: AbortSignal.timeout(5000),
            }),
            input = {
              serviceId: s.id,
              trackingId: snapshot.tracking.id,
              trackingVersion: snapshot.tracking.version,
              publisherKey: key,
              fix: fix(2, 0.00001),
            };
          assert.equal(
            (await ack(publisher, "service:location:update", input)).ok,
            true,
          );
          const [event] = await incoming;
          assert.equal(event.serviceId, s.id);
          assert.equal(event.point.sequence, 2);
          assert.equal(event.code, undefined);
          assert.equal(
            (await ack(publisher, "service:location:update", input)).ok,
            false,
          );
          assert.equal(
            (
              await ack(outsider, "service:location:update", {
                ...input,
                fix: fix(3),
              })
            ).ok,
            false,
          );
          assert.equal(
            (
              await ack(publisher, "service:location:update", {
                ...input,
                fix: { ...fix(3), accuracy: 0 },
              })
            ).ok,
            false,
          );
          assert.equal(
            (
              await ack(publisher, "service:location:update", {
                ...input,
                fix: { ...fix(4), deviceAt: Date.now() - 60000 },
              })
            ).ok,
            false,
          );
          await wait(80);
          assert.equal(leaked, 0);
          const tracking = (
            await get(buyer, "/" + s.id + "/tracking").expect(200)
          ).body.data;
          assert.equal(tracking.trackingStatus, "LIVE");
          assert.equal(tracking.point.sequence, 2);
          await get(w, "/" + s.id + "/tracking").expect(403);
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Customer cancelled test",
          }).expect(200);
          await post(buyer, "/" + s.id + "/cancel", { reason: "Retry" }).expect(
            200,
          );
          assert.equal(
            (
              await ack(publisher, "service:location:update", {
                ...input,
                fix: fix(5),
              })
            ).ok,
            false,
          );
          assert.equal(await (await serviceRedis()).get(pointKey(s.id)), null);
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "STOPPED",
          );
          customer.disconnect();
          publisher.disconnect();
          outsider.disconnect();
        },
      );
      await t.test(
        "takeover fences stale devices; pause and travel OFF revoke locations",
        async () => {
          const s = await create(),
            key = randomUUID();
          await post(w, "/" + s.id + "/accept", {
            consent: true,
            publisherKey: key,
            initialFix: fix(),
            transportMode: "DRIVE",
          }).expect(200);
          const old = (await get(w, "/" + s.id)).body.data.tracking;
          const newKey = randomUUID(),
            renewed = (
              await post(w, "/" + s.id + "/tracking/resume", {
                consent: true,
                publisherKey: newKey,
                initialFix: fix(),
                transportMode: "DRIVE",
              }).expect(200)
            ).body.data;
          assert(renewed.tracking.version > old.version);
          await post(w, "/" + s.id + "/tracking/pause", {
            trackingId: old.id,
            trackingVersion: old.version,
            publisherKey: key,
          }).expect(200);
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "LIVE",
          );
          await db.$transaction(async (tx) => {
            await tx.workerProfile.update({
              where: { profileId: w.profileId! },
              data: { travel: false },
            });
            await workerTravelChanged(tx, w.profileId!, false, w.id);
          });
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "PAUSED",
          );
          assert.equal(await (await serviceRedis()).get(pointKey(s.id)), null);
          await post(w, "/" + s.id + "/tracking/resume", {
            consent: true,
            publisherKey: randomUUID(),
            initialFix: fix(),
            transportMode: "DRIVE",
          }).expect(409);
          await post(w, "/" + s.id + "/cancel", {
            reason: "Worker cancelled after travel change",
          }).expect(200);
          await db.workerProfile.update({
            where: { profileId: w.profileId! },
            data: { travel: true },
          });
        },
      );
      await t.test("arrival radius releases the code but manual arrival is required before completion",async()=>{
        const s=await create();
        await accept(s.id);
        await post(w,"/"+s.id+"/en-route").expect(200);
        await reachArrivalRadius(s.id);
        const nearby=(await get(w,"/"+s.id)).body.data;
        assert.equal(nearby.status,"EN_ROUTE");
        assert.equal(nearby.permissions.complete,false);
        assert(nearby.arrival.detectedAt);
        const code=(await get(buyer,"/"+s.id+"/completion-otp").expect(200)).body.data.code;
        await post(w,"/"+s.id+"/complete",{code}).expect(409);
        const arrived=await post(w,"/"+s.id+"/arrived").expect(200);
        assert.equal(arrived.body.data.status,"ARRIVED");
        assert.equal(arrived.body.data.permissions.complete,true);
        await post(w,"/"+s.id+"/complete",{code}).expect(200);
      });
      await t.test(
        "OTP remains requester-only, attempt limits commit, regeneration invalidates prior code",
        async () => {
          const s = await create();
          await accept(s.id).then((r) => assert.equal(r.status, 200));
          await get(buyer,"/"+s.id+"/completion-otp").expect(409);
          await reachArrivalRadius(s.id);
          await post(w, "/"+s.id+"/arrived").expect(200);
          await get(w, "/" + s.id + "/completion-otp").expect(404);
          await get(other, "/" + s.id + "/completion-otp").expect(404);
          const original = (
            await get(buyer, "/" + s.id + "/completion-otp").expect(200)
          ).body.data.code;
          assert.match(original, /^\d{6}$/);
          assert.equal(
            (await get(buyer, "/" + s.id + "/completion-otp")).body.data.code,
            original,
          );
          const row = await db.skilledWorkerService.findUniqueOrThrow({
            where: { id: s.id },
          });
          assert.notEqual(row.otpDigest, original);
          assert(
            !JSON.stringify((await get(w, "/" + s.id)).body.data).includes(
              '"code"',
            ),
          );
          const wrong = original === "000000" ? "111111" : "000000";
          for (let i = 0; i < 5; i++)
            await post(w, "/" + s.id + "/complete", { code: wrong }).expect(
              422,
            );
          await post(w, "/" + s.id + "/complete", { code: original }).expect(
            422,
          );
          assert.equal(
            (await get(buyer, "/" + s.id + "/completion-otp")).body.data
              .available,
            false,
          );
          await post(buyer, "/" + s.id + "/completion-otp/regenerate").expect(
            429,
          );
          await db.skilledWorkerService.update({
            where: { id: s.id },
            data: {
              otpLockedUntil: new Date(Date.now() - 1000),
              otpIssuedAt: new Date(Date.now() - 120000),
            },
          });
          const renewed = (
            await post(buyer, "/" + s.id + "/completion-otp/regenerate").expect(
              200,
            )
          ).body.data.code;
          assert.notEqual(renewed, original);
          await post(w, "/" + s.id + "/complete", { code: original }).expect(
            422,
          );
          await post(other, "/" + s.id + "/complete", { code: renewed }).expect(
            404,
          );
          await post(buyer, "/" + s.id + "/complete", { code: renewed }).expect(
            404,
          );
          await post(w, "/" + s.id + "/complete", { code: renewed }).expect(
            200,
          );
          await post(w, "/" + s.id + "/complete", { code: renewed }).expect(
            200,
          );
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Cannot cancel completed",
          }).expect(409);
          await get(buyer, "/" + s.id + "/completion-otp").expect(409);
          assert.equal(await (await serviceRedis()).get(pointKey(s.id)), null);
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.review.eligible,
            true,
          );
          const reviews = await Promise.all([
            post(buyer, "/" + s.id + "/review", {
              stars: 5,
              body: "The fixture service was completed correctly.",
            }),
            post(buyer, "/" + s.id + "/review", {
              stars: 4,
              body: "A concurrent duplicate review must be rejected.",
            }),
          ]);
          assert.deepEqual(reviews.map((r) => r.status).sort(), [201, 409]);
          const publicReviews = (
            await request(app)
              .get("/api/v1/public/listing-profiles/" + w.id + "/reviews")
              .expect(200)
          ).body.data;
          assert.equal(publicReviews.reviewCount, 1);
          assert(publicReviews.rating >= 4);
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.review.submitted,
            true,
          );
        },
      );
      await t.test(
        "another completed service cannot enable a second review for the same worker",
        async () => {
          const s = await create();
          await accept(s.id);
          await reachArrivalRadius(s.id);
          await post(w, "/"+s.id+"/arrived").expect(200);
          const code = (await get(buyer, "/" + s.id + "/completion-otp")).body
            .data.code;
          await post(w, "/" + s.id + "/complete", { code }).expect(200);
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.review.eligible,
            false,
          );
          await post(buyer, "/" + s.id + "/review", {
            stars: 5,
            body: "This must never create another review.",
          }).expect(409);
          const otherService = await create(buyer, w2);
          await accept(otherService.id, w2);
          await reachArrivalRadius(otherService.id,w2);
          await post(w2, "/"+otherService.id+"/arrived").expect(200);
          const otherCode = (
            await get(buyer, "/" + otherService.id + "/completion-otp")
          ).body.data.code;
          await post(w2, "/" + otherService.id + "/complete", {
            code: otherCode,
          }).expect(200);
          await post(buyer, "/" + otherService.id + "/review", {
            stars: 5,
            body: "A separate worker can receive a separate review.",
          }).expect(201);
        },
      );
      await t.test(
        "cancellation and completion race cannot both succeed",
        async () => {
          const s = await create(other);
          await accept(s.id);
          await reachArrivalRadius(s.id);
          await post(w, "/"+s.id+"/arrived").expect(200);
          const code = (await get(other, "/" + s.id + "/completion-otp")).body
            .data.code;
          const results = await Promise.all([
            post(other, "/" + s.id + "/cancel", {
              reason: "Concurrent customer cancellation",
            }),
            post(w, "/" + s.id + "/complete", { code }),
          ]);
          assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
          const stored = await db.skilledWorkerService.findUniqueOrThrow({
            where: { id: s.id },
          });
          assert.notEqual(
            Boolean(stored.completedAt),
            Boolean(stored.cancelledAt),
          );
        },
      );
      await t.test(
        "OSRM route failures preserve GPS and route calls are throttled",
        async () => {
          const s = await create(other);
          await accept(s.id);
          await post(w, "/" + s.id + "/en-route").expect(200);
          const originalFetch = globalThis.fetch;
          await wait(500);
          await (
            await serviceRedis()
          ).del([
            "tpp:skilled:route-lock:" + s.id,
            "tpp:skilled:osrm:open",
            "tpp:skilled:osrm:failures",
          ]);
          let calls = 0;
          globalThis.fetch = async () => {
            calls++;
            return new Response(
              JSON.stringify({
                code: "Ok",
                routes: [
                  {
                    duration: 120,
                    distance: 950,
                    geometry: {
                      type: "LineString",
                      coordinates: [
                        [76.85, 30.35],
                        [76.86, 30.36],
                      ],
                    },
                  },
                ],
              }),
              { status: 200 },
            );
          };
          try {
            await recalculateRoute(s.id, true);
            await recalculateRoute(s.id);
            assert.equal(calls, 1);
            const snapshot = (await get(other, "/" + s.id + "/tracking")).body
              .data;
            assert.equal(snapshot.route.distanceMeters, 950);
            assert(
              snapshot.route.estimatedArrivalAt >= snapshot.route.calculatedAt,
            );
            const redis = await serviceRedis();
            await redis.del("tpp:skilled:route-lock:" + s.id);
            globalThis.fetch = async () => {
              throw new Error("Synthetic route outage");
            };
            await recalculateRoute(s.id).catch(() => {});
            assert.equal(
              (await get(other, "/" + s.id + "/tracking")).body.data.point
                .latitude,
              fix().latitude,
            );
          } finally {
            globalThis.fetch = originalFetch;
          }
          await post(w, "/" + s.id + "/cancel", {
            reason: "End route provider test",
          }).expect(200);
          const cleaned = await (
            await serviceRedis()
          ).mGet([
            pointKey(s.id),
            routeKey(s.id),
            "tpp:skilled:route-lock:" + s.id,
            "tpp:skilled:route-unavailable:" + s.id,
            "tpp:skilled:heartbeat:" + s.id,
          ]);
          assert(cleaned.every((value) => value === null));
        },
      );
      await t.test(
        "pending and cancelled requests cannot be reviewed; worker peers are rejected",
        async () => {
          const s = await create();
          await post(buyer, "/" + s.id + "/review", {
            stars: 5,
            body: "Premature review is not allowed.",
          }).expect(403);
          await post(w, "/" + s.id + "/review", {
            stars: 5,
            body: "Worker peer review is not allowed.",
          }).expect(403);
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Cancel review fixture",
          });
          await post(buyer, "/" + s.id + "/review", {
            stars: 5,
            body: "Cancelled requests cannot be reviewed.",
          }).expect(403);
        },
      );
      await t.test(
        "SMTP failure does not roll back lifecycle; durable events dispatch without sensitive data",
        async () => {
          const s = await create();
          await db.user.update({
            where: { id: w.id },
            data: { email: "skilled-service-test@example.invalid" },
          });
          const customer = await socket(buyer),
            workerSocket = await socket(w),
            notification = socketOnce(workerSocket, "notification:new", {
              signal: AbortSignal.timeout(5000),
            });
          const failedSmtp = {
            from: "fixture@example.invalid",
            transport: {
              sendMail: async () => {
                throw new Error("Synthetic SMTP failure");
              },
            },
          } as unknown as NonNullable<
            Parameters<typeof deliverServiceEvents>[0]
          >;
          await deliverServiceEvents(failedSmtp, s.id);
          const [message] = await notification;
          assert.equal(message.serviceId, s.id);
          assert.equal(message.code, undefined);
          assert.doesNotMatch(
            JSON.stringify(message),
            /latitude|longitude|otpNonce|otpDigest|Fixture private address/,
          );
          assert.equal(
            (await get(buyer, "/" + s.id)).body.data.status,
            "PENDING",
          );
          const jobs = await db.skilledServiceDelivery.findMany({
            where: { serviceId: s.id },
          });
          assert(
            jobs.some(
              (job) => job.publishedAt && !job.mailSentAt && job.attempts > 0,
            ),
          );
          await db.user.update({ where: { id: w.id }, data: { email: null } });
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Finish SMTP fixture",
          });
          customer.disconnect();
          workerSocket.disconnect();
        },
      );
      await t.test(
        "service lists remain scoped, statuses persist, admin counts are non-sensitive",
        async () => {
          const sent = (await get(buyer, "/my-requests").expect(200)).body.data;
          assert(
            sent.items.every(
              (s: { requester: { id: string } }) => s.requester.id === buyer.id,
            ),
          );
          await get(w, "/my-requests").expect(403);
          await get(buyer, "/received-requests").expect(403);
          await get(admin, "/my-requests").expect(403);
          await get(buyer, "/admin/requests").expect(403);
          await get(w, "/admin/requests").expect(403);
          await get(admin, "/admin/requests").expect(200);
          const stats = (await get(admin, "/admin/summary").expect(200)).body
            .data;
          assert(stats.counts.COMPLETED >= 3);
          assert(!JSON.stringify(stats).includes("latitude"));
        },
      );
      await t.test(
        "strict worker progression, rejection and expired OTP renewal",
        async () => {
          const pending = await create();
          await accept(pending.id, w2).then((r) => assert.equal(r.status, 404));
          await post(w, "/" + pending.id + "/reject", {
            reason: "Worker is unavailable",
          }).expect(200);
          await accept(pending.id).then((r) => assert.equal(r.status, 409));
          await post(buyer, "/" + pending.id + "/cancel", {
            reason: "Cannot cancel rejection",
          }).expect(409);
          const s = await create();
          await accept(s.id);
          await post(buyer, "/" + s.id + "/en-route").expect(404);
          await post(w, "/" + s.id + "/en-route").expect(200);
          await post(w,"/"+s.id+"/arrived").expect(409);
          await reachArrivalRadius(s.id);
          await post(w, "/" + s.id + "/arrived").expect(200);
          await post(w, "/" + s.id + "/en-route").expect(409);
          await db.skilledWorkerService.update({
            where: { id: s.id },
            data: {
              otpExpiresAt: new Date(Date.now() - 1000),
              otpIssuedAt: new Date(Date.now() - 120000),
            },
          });
          assert.equal(
            (await get(buyer, "/" + s.id + "/completion-otp")).body.data
              .available,
            false,
          );
          await post(w, "/" + s.id + "/complete", { code: "000000" }).expect(
            422,
          );
          const renewed = (
            await post(buyer, "/" + s.id + "/completion-otp/regenerate").expect(
              200,
            )
          ).body.data;
          await post(w, "/" + s.id + "/complete", {
            code: renewed.code,
          }).expect(200);
          const history = (await get(buyer, "/" + s.id)).body.data.history;
          assert.deepEqual(
            history.map((h: { status: string }) => h.status),
            ["PENDING", "ACCEPTED", "EN_ROUTE", "ARRIVED", "COMPLETED"],
          );
        },
      );
      await t.test(
        "stale and expired coordinates are labelled and removed; old publishers are fenced",
        async () => {
          const s = await create(),
            key = randomUUID();
          await post(w, "/" + s.id + "/accept", {
            consent: true,
            publisherKey: key,
            initialFix: fix(),
            transportMode: "DRIVE",
          });
          const old = (await get(w, "/" + s.id)).body.data.tracking,
            publisher = await socket(w),
            redis = await serviceRedis();
          const raw = JSON.parse((await redis.get(pointKey(s.id)))!);
          await redis.set(
            pointKey(s.id),
            JSON.stringify({ ...raw, receivedAt: Date.now() - 40000 }),
            { EX: 120 },
          );
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "STALE",
          );
          await redis.set(
            pointKey(s.id),
            JSON.stringify({ ...raw, receivedAt: Date.now() - 130000 }),
            { EX: 120 },
          );
          const expired = (await get(buyer, "/" + s.id + "/tracking")).body
            .data;
          assert.equal(expired.trackingStatus, "OFFLINE");
          assert.equal(expired.point, undefined);
          await post(w, "/" + s.id + "/tracking/resume", {
            consent: true,
            publisherKey: randomUUID(),
            initialFix: fix(),
            transportMode: "DRIVE",
          }).expect(200);
          assert.equal(
            (
              await ack(publisher, "service:location:update", {
                serviceId: s.id,
                trackingId: old.id,
                trackingVersion: old.version,
                publisherKey: key,
                fix: fix(3),
              })
            ).ok,
            false,
          );
          await post(w, "/" + s.id + "/tracking/pause").expect(200);
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data.point,
            undefined,
          );
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Close privacy fixture",
          });
          publisher.disconnect();
        },
      );
      await t.test(
        "legacy arrival pauses its publisher, preserves persistent-sharing permission, and navigation stays participant scoped",
        async () => {
          const s = await create();
          await post(w, "/" + s.id + "/accept", {
            consent: true,
            publisherKey: randomUUID(),
            initialFix: fix(),
            transportMode: "WALK",
          }).expect(422);
          await accept(s.id);
          const { serviceAdvertiserProfile } =
            await import("../src/workspace/service-advertiser-profile.js");
          assert.equal(
            (await serviceAdvertiserProfile(tenant.id, w.id))?.worker?.busy,
            true,
          );
          await get(w, "/" + s.id + "/tracking").expect(403);
          await get(w, "/" + s.id + "/navigation").expect(200);
          await get(other, "/" + s.id + "/navigation").expect(403);
          await post(w, "/" + s.id + "/en-route").expect(200);
          await reachArrivalRadius(s.id);
          await post(w, "/" + s.id + "/arrived").expect(200);
          const arrived = (await get(buyer, "/" + s.id)).body.data;
          assert.equal(arrived.status, "ARRIVED");
          assert(arrived.arrivedAt);
          assert.equal(
            (await get(w, "/" + s.id)).body.data.permissions.share,
            true,
          );
          const tracking = (await get(buyer, "/" + s.id + "/tracking")).body
            .data;
          assert.equal(tracking.trackingStatus, "PAUSED");
          assert.equal(tracking.point, undefined);
          await post(w, "/" + s.id + "/tracking/resume", {
            consent: true,
            publisherKey: randomUUID(),
            initialFix: fix(),
            transportMode: "DRIVE",
          }).expect(403);
          const otp = (await get(buyer, "/" + s.id + "/completion-otp")).body
            .data.code;
          await post(w, "/" + s.id + "/complete", { code: otp }).expect(200);
          assert.equal(
            (await serviceAdvertiserProfile(tenant.id, w.id))?.worker?.busy,
            false,
          );
        },
      );
      await t.test(
        "a delayed Redis snapshot cannot hold cancellation locks or return revoked GPS",
        async () => {
          const s = await create();
          await accept(s.id);
          const redis = await serviceRedis(),
            original = redis.mGet.bind(redis);
          let release!: () => void, entered!: () => void;
          const gate = new Promise<void>((resolve) => {
              release = resolve;
            }),
            read = new Promise<void>((resolve) => {
              entered = resolve;
            });
          const cacheMock = t.mock.method(redis, "mGet", (async (keys: string[]) => {
            const result = await original(keys);
            if (keys.includes("tpp:skilled:route-unavailable:" + s.id)) {
              entered();
              await gate;
            }
            return result;
          }) as typeof redis.mGet);
          const pending = get(buyer, "/" + s.id + "/tracking").then(
            (response) => response,
          );
          try {
            await Promise.race([
              read,
              wait(15000).then(() => {
                throw Error("Snapshot did not read the cache");
              }),
            ]);
            await post(buyer, "/" + s.id + "/cancel", {
              reason: "Customer cancelled while a cache read was delayed",
            }).expect(200);
            release();
            const response = await pending;
            assert.equal(response.status, 200);
            assert.equal(response.body.data.trackingStatus, "STOPPED");
            assert.equal(response.body.data.point, undefined);
            assert.equal(response.body.data.route, undefined);
          } finally {
            release();
            cacheMock.mock.restore();
            await pending;
          }
        },
      );
      await t.test(
        "existing internal notes are private to the assigned worker and admin",
        async () => {
          const s = await create();
          const path = "/api/v1/workspace/inquiries/" + s.id + "/notes";
          await request(app)
            .post(path)
            .set("Cookie", w.cookie)
            .set("Origin", origin)
            .send({ text: "Private worker follow-up note" })
            .expect(201);
          const notes = await request(app)
            .get(path)
            .set("Cookie", w.cookie)
            .expect(200);
          assert.equal(
            notes.body.data[0].text,
            "Private worker follow-up note",
          );
          await request(app).get(path).set("Cookie", buyer.cookie).expect(403);
          await request(app).get(path).set("Cookie", admin.cookie).expect(200);
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Notes test finished",
          }).expect(200);
        },
      );
      await t.test(
        "worker cancellation retains real actor/date/reason and queues customer delivery",
        async () => {
          const s = await create();
          await accept(s.id);
          await post(w, "/" + s.id + "/cancel", {
            reason: "Worker cannot reach the agreed location",
          }).expect(200);
          const customer = (await get(buyer, "/" + s.id)).body.data;
          assert.equal(customer.cancellation.by, "Worker");
          assert(customer.cancellation.at);
          assert.equal(
            customer.cancellation.reason,
            "Worker cannot reach the agreed location",
          );
          assert.equal(customer.review.eligible, false);
          assert.equal(customer.destination, undefined);
          const job = await db.skilledServiceDelivery.findFirst({
            where: {
              serviceId: s.id,
              eventName: "service:request:cancelled",
              recipientId: buyer.id,
            },
          });
          assert.equal(job?.sendEmail, true);
        },
      );
      await t.test(
        "revoking a worker session immediately removes live location",
        async () => {
          const assigned = await worker(),
            s = await create(buyer, assigned);
          await accept(s.id, assigned);
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "LIVE",
          );
          await sessionService.revokeToken(
            assigned.cookie.slice(assigned.cookie.indexOf("=") + 1),
          );
          assert.equal(await (await serviceRedis()).get(pointKey(s.id)), null);
          assert.equal(
            (await get(buyer, "/" + s.id + "/tracking")).body.data
              .trackingStatus,
            "PAUSED",
          );
          await post(assigned, "/" + s.id + "/arrived").expect(401);
          await post(buyer, "/" + s.id + "/cancel", {
            reason: "Worker session revoked",
          }).expect(200);
        },
      );
      await t.test(
        "socket handshake rejects missing authentication and untrusted origins",
        async () => {
          for (const headers of [
            { Origin: origin },
            {
              Origin: "https://untrusted.example.invalid",
              Cookie: buyer.cookie,
            },
          ]) {
            const bad = io(`http://127.0.0.1:${port}/services`, {
              path: "/api/v1/services/socket.io",
              transports: ["websocket"],
              reconnection: false,
              extraHeaders: Object.fromEntries(
                Object.entries(headers).filter(
                  (entry): entry is [string, string] =>
                    typeof entry[1] === "string",
                ),
              ),
            });
            sockets.push(bad);
            const error = await new Promise((resolve, reject) => {
              const timer = setTimeout(
                () => reject(Error("Expected socket rejection")),
                5000,
              );
              bad.once("connect_error", (error) => {
                clearTimeout(timer);
                resolve(error);
              });
            });
            assert(error);
            assert.equal(bad.connected, false);
            bad.disconnect();
          }
        },
      );
      await t.test(
        "generic unconfirmed worker enquiries cannot bypass the unified destination confirmation",
        async () => {
          const listing = await db.workspaceItem.findFirstOrThrow({
            where: {
              tenantId: tenant.id,
              ownerId: w.id,
              collection: "WORKER_PROFILES",
            },
          });
          const enquiry = await request(app)
            .post("/api/v1/workspace/serviceInquiries")
            .set("Cookie", other.cookie)
            .set("Origin", origin)
            .send({
              title: "Ordinary worker enquiry",
              data: {
                workerProfileId: listing.id,
                fullName: "Ordinary fixture requester",
                phone: "+19995550123",
                message: "Normal enquiry regression fixture.",
                consentAccepted: true,
              },
            })
            .expect(422);
          assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id,title:"Ordinary worker enquiry"}}),0);
          assert.equal(
            await db.skilledWorkerService.count({
              where: { tenantId: tenant.id, requesterId: other.id, workType: "Ordinary worker enquiry" },
            }),
            0,
          );
        },
      );
    } finally {
      for (const s of sockets) s.disconnect();
      await socketServer.close();
      const services = await db.skilledWorkerService.findMany({
        where: { tenantId: tenant.id },
        select: { id: true },
      });
      const redis = await serviceRedis();
      for (const s of services)
        await redis.del([
          pointKey(s.id),
          routeKey(s.id),
          "tpp:skilled:route-lock:" + s.id,
        ]);
      await db.advertiserReview.deleteMany({ where: { tenantId: tenant.id } });
      await db.skilledServiceDelivery.deleteMany({
        where: { service: { tenantId: tenant.id } },
      });
      await db.skilledServiceTracking.deleteMany({
        where: { service: { tenantId: tenant.id } },
      });
      await db.skilledWorkerService.deleteMany({
        where: { tenantId: tenant.id },
      });
      await db.workspaceItem.deleteMany({ where: { tenantId: tenant.id } });
      await db.domainProfile.deleteMany({
        where: { user: { tenantId: tenant.id } },
      });
      await db.tenant.delete({ where: { id: tenant.id } });
      env.PUBLIC_TENANT_ID = priorTenant;
      await closeServiceRedis();
      await db.$disconnect();
    }
  },
);
