import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { z } from "zod";
import { serviceSocketPath } from "@the-property-pillar/contracts";
import { env } from "../config/env.js";
import { sessionService } from "../services/session.service.js";
import { prisma as db } from "../database/prisma.js";
import { ApiError } from "../utils/api-error.js";
import { logger } from "../utils/logger.js";
import { activeStatuses, digest } from "./security.js";
import { locked } from "./service.js";
import {
  publishLocation,
  publishSchema,
  trackingSnapshot,
} from "./tracking.js";
import { serviceRedis, setServiceDispatch } from "./runtime.js";
const idSchema = z.object({ serviceId: z.string().min(1).max(100) }).strict();
const heartbeatSchema = idSchema
  .extend({
    trackingId: z.string().uuid(),
    trackingVersion: z.number().int().positive(),
    publisherKey: z.string().uuid(),
  })
  .strict();
function cookieToken(header: string | undefined) {
  const parts = (header ?? "")
    .split(";")
    .map((p) => p.trim())
    .filter((p) => p.startsWith(env.SESSION_COOKIE_NAME + "="));
  if (parts.length !== 1) return undefined;
  try {
    return decodeURIComponent(
      parts[0]!.slice(env.SESSION_COOKIE_NAME.length + 1),
    );
  } catch {
    return undefined;
  }
}
export async function attachServiceSockets(server: HttpServer) {
  // Attach the HTTP upgrade handler only after authentication and the adapter are ready.
  const io = new Server({
    path: serviceSocketPath,
    transports: ["websocket"],
    maxHttpBufferSize: 8192,
    pingInterval: 10000,
    pingTimeout: 15000,
    serveClient: false,
    cors: { origin: env.allowedOrigins, credentials: true },
    allowRequest: (req, done) =>
      done(
        null,
        typeof req.headers.origin === "string" &&
          env.allowedOrigins.includes(req.headers.origin),
      ),
  });
  const namespace = io.of("/services");
  let adapterClients: Awaited<ReturnType<typeof serviceRedis>>[] = [];
  if (env.REDIS_URL) {
    try {
      const redis = await serviceRedis(),
        pub = redis.duplicate(),
        sub = redis.duplicate();
      pub.on("error", () => {});
      sub.on("error", () => {});
      await Promise.all([pub.connect(), sub.connect()]);
      io.adapter(createAdapter(pub, sub));
      adapterClients = [pub, sub];
    } catch {
      logger.warn(
        "Service realtime adapter unavailable; configure Redis before enabling instant tracking.",
      );
    }
  }
  namespace.use(async (socket, next) => {
    try {
      const token = cookieToken(socket.handshake.headers.cookie);
      const session = token && (await sessionService.resolve(token));
      if (!session) return next(new Error("AUTHENTICATION_REQUIRED"));
      socket.data.token = token;
      socket.data.session = session;
      next();
    } catch {
      next(new Error("AUTHENTICATION_REQUIRED"));
    }
  });
  setServiceDispatch((room, event, payload) => {
    namespace.to(room).emit(event, payload);
    if (
      ["service:request:cancelled", "service:request:completed"].includes(
        event,
      ) &&
      typeof payload.serviceId === "string"
    ) {
      const serviceRoom = "service:" + payload.serviceId;
      namespace
        .in(serviceRoom + ":customer")
        .socketsLeave(serviceRoom + ":customer");
      namespace.in(serviceRoom).socketsLeave(serviceRoom);
    }
  });
  namespace.on("connection", (socket) => {
    socket.join("user:" + socket.data.session.userId);
    let windowStart = Date.now(),
      count = 0;
    const run = (
      event: string,
      operation: (
        value: unknown,
        session: NonNullable<
          Awaited<ReturnType<typeof sessionService.resolve>>
        >,
      ) => Promise<unknown>,
    ) =>
      socket.on(event, async (value: unknown, ack: unknown) => {
        try {
          if (Date.now() - windowStart > 10000) {
            windowStart = Date.now();
            count = 0;
          }
          if (++count > 40)
            throw new ApiError(
              429,
              "SOCKET_RATE_LIMIT",
              "Too many socket events.",
            );
          const session = await sessionService.resolve(socket.data.token);
          if (!session) {
            socket.disconnect(true);
            return;
          }
          const result = await operation(value, session);
          if (typeof ack === "function") ack({ ok: true, data: result });
        } catch (error) {
          if (typeof ack === "function")
            ack({
              ok: false,
              error: {
                code: error instanceof ApiError ? error.code : "INVALID_EVENT",
                status: error instanceof ApiError ? error.statusCode : 400,
                message:
                  error instanceof ApiError
                    ? error.message
                    : "Invalid service event.",
              },
            });
        }
      });
    run("service:subscribe", async (value, session) => {
      const { serviceId } = idSchema.parse(value),
        s = await db.skilledWorkerService.findFirst({
          where: {
            id: serviceId,
            tenantId: session.tenantId,
            OR: [{ requesterId: session.userId }, { workerId: session.userId }],
          },
        });
      if (!s || session.role === "ADMIN")
        throw new ApiError(
          403,
          "SERVICE_FORBIDDEN",
          "This service is outside your account.",
        );
      if (socket.rooms.size > 30)
        throw new ApiError(
          429,
          "SOCKET_SUBSCRIPTIONS",
          "Too many subscriptions.",
        );
      await socket.join("service:" + serviceId);
      if (
        s.requesterId === session.userId &&
        s.mode === "INSTANT" &&
        activeStatuses.includes(s.status)
      ) {
        await socket.join("service:" + serviceId + ":customer");
        return trackingSnapshot(session, serviceId);
      }
      return {
        serviceId,
        reference: s.reference,
        version: s.version,
        status: s.status,
        serverTimestamp: Date.now(),
      };
    });
    run("service:unsubscribe", async (value) => {
      const { serviceId } = idSchema.parse(value);
      await socket.leave("service:" + serviceId);
      await socket.leave("service:" + serviceId + ":customer");
      return { unsubscribed: true };
    });
    run("service:location:update", async (value, session) => {
      const input = publishSchema.parse(value);
      await publishLocation(session, input);
      socket.data.publisher = { ...input, fix: undefined };
      return {
        received: true,
        sequence: input.fix.sequence,
        serverTimestamp: Date.now(),
      };
    });
    run("service:tracking:heartbeat", async (value, session) => {
      const input = heartbeatSchema.parse(value);
      return db.$transaction(async (tx) => {
        const s = await locked(tx, input.serviceId, session),
          t = await tx.skilledServiceTracking.findUnique({
            where: { serviceId: s.id },
          });
        if (
          s.workerId !== session.userId ||
          !activeStatuses.includes(s.status) ||
          t?.status !== "ACTIVE" ||
          t.id !== input.trackingId ||
          t.version !== input.trackingVersion ||
          t.authSessionId !== session.sessionId ||
          t.publisherHash !== digest(input.publisherKey)
        )
          throw new ApiError(
            403,
            "TRACKING_REVOKED",
            "This publisher is no longer active.",
          );
        const redis = await serviceRedis();
        await redis.set("tpp:skilled:heartbeat:" + s.id, String(Date.now()), {
          EX: 45,
        });
        return {
          serviceId: s.id,
          reference: s.reference,
          version: s.version,
          serverTimestamp: Date.now(),
        };
      });
    });
    const authTimer = setInterval(async () => {
      try {
        if (!(await sessionService.resolve(socket.data.token)))
          socket.disconnect(true);
      } catch {
        socket.disconnect(true);
      }
    }, 15000);
    authTimer.unref();
    socket.on("disconnect", () => {
      clearInterval(authTimer);
      // A transport drop is not a privacy revocation. Reconnect with the same
      // fenced authority; stale/offline timestamps still reflect missing GPS.
      // Explicit pause, session revocation and terminal service states stop it.
    });
  });
  io.attach(server);
  return {
    io,
    close: async () => {
      setServiceDispatch(() => {});
      await new Promise<void>((resolve) => io.close(() => resolve()));
      await Promise.all(
        adapterClients.map((c) => (c.isOpen ? c.quit() : undefined)),
      );
    },
  };
}
