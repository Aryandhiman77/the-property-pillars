import { z } from "zod";
import { osrmProvider } from "./routing-provider.js";
import type {
  ServicePoint,
  ServiceRoute,
  ServiceTrackingSnapshot,
} from "@the-property-pillar/contracts";
import { prisma as db } from "../database/prisma.js";
import { env } from "../config/env.js";
import { selectedServiceOrigin } from "./selected-origin.js";
import {serviceArrival} from "./arrival.js";
import {trackingStart} from "./tracking-start.js";
import { ApiError } from "../utils/api-error.js";
import type { AuthSessionContext as Session } from "../types/auth.js";
import {
  activeStatuses,
  digest,
  trackingFixSchema,
  metres,
  validateFix,
  type Fix,
} from "./security.js";
import { conflict, locked, notice, stopTracking, releaseArrivalOtp,transition } from "./service.js";
import { deviatedFromRoute } from "./route-deviation.js";
import {
  pointKey,
  routeKey,
  serviceDispatch,
  serviceRate,
  serviceRedis,
} from "./runtime.js";
type StoredPoint = ServicePoint & {
  trackingId: string;
  trackingVersion: number;
};
export const publishSchema = z
  .object({
    serviceId: z.string().max(100),
    trackingId: z.string().uuid(),
    trackingVersion: z.number().int().positive(),
    publisherKey: z.string().uuid(),
    fix: trackingFixSchema,
  })
  .strict();
export async function publishLocation(
  session: Session,
  input: z.infer<typeof publishSchema>,
  options:{test?:boolean}={},
) {
  if(options.test&&!env.locationTestingEnabled)throw new ApiError(404,"NOT_FOUND","Not found.");
  if (!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)
    throw new ApiError(
      503,
      "INSTANT_UNAVAILABLE",
      "Live tracking is currently unavailable.",
    );
  validateFix(input.fix);
  await serviceRate("gps:" + session.userId, 20, 10);
  await db.$transaction(
    async (tx) => {
      const s = await locked(tx, input.serviceId, session),
        t = await tx.skilledServiceTracking.findUnique({
          where: { serviceId: s.id },
        });
      if (
        s.workerId !== session.userId ||
        session.role !== "BLUE_COLLAR_WORKER" ||
        s.mode !== "INSTANT" ||
        !activeStatuses.includes(s.status) ||
        !t ||
        t.status !== "ACTIVE" ||
        t.id !== input.trackingId ||
        t.version !== input.trackingVersion ||
        t.authSessionId !== session.sessionId ||
        t.publisherHash !== digest(input.publisherKey)
      )
        throw new ApiError(
          403,
          "TRACKING_REVOKED",
          "This publishing session is no longer authorized.",
        );
      const profile = await tx.workerProfile.findUnique({
        where: { profileId: s.workerProfileId },
        select: { travel: true },
      });
      if (!profile?.travel) throw conflict();
      if (selectedServiceOrigin(s.acceptanceLocation, t.version))
        throw new ApiError(409, "TRACKING_REVOKED", "This session is sharing a selected pin. Start GPS sharing to publish GPS updates.");
      const redis = await serviceRedis(),
        raw = await redis.get(pointKey(s.id)),
        previous: StoredPoint | null = raw ? JSON.parse(raw) : null;
      if (
        previous &&
        previous.trackingId === t.id &&
        previous.trackingVersion === t.version
      ) {
        if (
          input.fix.sequence <= previous.sequence ||
          input.fix.deviceAt < previous.deviceAt
        )
          throw new ApiError(
            409,
            "GPS_REPLAY",
            "An older location update was discarded.",
          );
        const seconds = (input.fix.deviceAt - previous.deviceAt) / 1000,
          distance = metres(previous, input.fix);
        // Provider/sensor corrections can jump abruptly. Render the fresh
        // coordinates, but do not infer a driving speed from that correction.
        if (distance > 80 * seconds + previous.accuracy + input.fix.accuracy + 25)
          input={...input,fix:{...input.fix,speed:null,heading:null}};
      }
      const next=await releaseArrivalOtp(tx,s,input.fix,options.test?"TEST":"GPS");
      const point: StoredPoint = {
        ...input.fix,
        source:options.test?"TEST":"GPS",
        receivedAt: Date.now(),
        trackingId: t.id,
        trackingVersion: t.version,
      };
      await redis.set(pointKey(s.id), JSON.stringify(point), {
        EX: env.SKILLED_WORKER_LOCATION_TTL_SECONDS,
      });
      // The service lock prevents a terminal transaction from overtaking this dispatch.
      serviceDispatch(
        "service:" + s.id,
        "service:location:updated",
        {
          serviceId: s.id,
          reference: s.reference,
          version: next.version,
          serverTimestamp: Date.now(),
          point: { ...input.fix, source:point.source, receivedAt: point.receivedAt },
        },
      );
    },
    { timeout: 10000 },
  );
  void recalculateRoute(input.serviceId).catch(() => {});
}
export const resumeSchema = z
  .object({
    consent: z.literal(true),
    publisherKey: z.string().uuid(),
    initialFix: trackingFixSchema.optional(),
    selectedPin: z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180)}).strict().optional(),
    transportMode: z.literal("DRIVE"),
  })
  .strict()
  .refine(value => Boolean(value.initialFix) !== Boolean(value.selectedPin), {message:"Choose either a GPS reading or a map pin."});
export const startSchema=z.object({consent:z.literal(true),publisherKey:z.string().uuid(),initialFix:trackingFixSchema.optional(),transportMode:z.literal("DRIVE").default("DRIVE")}).strict();
export async function resumeTracking(
  session: Session,
  id: string,
  input: z.infer<typeof resumeSchema>,
  options:{persistent?:boolean;reconnect?:boolean}={},
) {
  if (input.initialFix) validateFix(input.initialFix);
  await db.$transaction(
    async (tx) => {
      const s = await locked(tx, id, session);
      if (
        s.workerId !== session.userId ||
        session.role !== "BLUE_COLLAR_WORKER" ||
        s.mode !== "INSTANT" ||
        !(options.persistent ? activeStatuses : ["ACCEPTED", "EN_ROUTE"]).includes(s.status)
      )
        throw missingTracking();
      if (!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED) throw missingTracking();
      const started=trackingStart(s.acceptanceLocation);
      if(options.reconnect&&(!started?.autoResume||started.authSessionId!==session.sessionId))throw new ApiError(403,"TRACKING_REVOKED","This device has not started location sharing for this service.");
      const prior=await tx.skilledServiceTracking.findUnique({where:{serviceId:id}});
      if(options.persistent&&started?.autoResume&&started.authSessionId===session.sessionId&&prior?.status==="ACTIVE"&&prior.authSessionId===session.sessionId&&prior.publisherHash===digest(input.publisherKey)&&!selectedServiceOrigin(s.acceptanceLocation,prior.version))return;
      await serviceRate("resume:" + session.userId, 6, 60);
      const worker = await tx.workerProfile.findUnique({
        where: { profileId: s.workerProfileId },
      });
      if (!worker?.travel)
        throw new ApiError(
          409,
          "TRAVEL_UNAVAILABLE",
          "Enable Willing to Travel before resuming location sharing.",
        );
      const t = await tx.skilledServiceTracking.update({
        where: { serviceId: id },
        data: {
          authSessionId: session.sessionId,
          publisherHash: digest(input.publisherKey),
          version: { increment: 1 },
          status: "ACTIVE",
          consentAt: new Date(),
          startedAt: new Date(),
          stoppedAt: null,
        },
      });
      const redis = await serviceRedis();
      await redis.del([
        pointKey(id),
        routeKey(id),
        "tpp:skilled:route-lock:" + id,
        "tpp:skilled:route-unavailable:" + id,
        "tpp:skilled:heartbeat:" + id,
      ]);
      if (input.initialFix) await redis.set(
        pointKey(id),
        JSON.stringify({
          ...input.initialFix,
          receivedAt: Date.now(),
          trackingId: t.id,
          trackingVersion: t.version,
        }),
        { EX: env.SKILLED_WORKER_LOCATION_TTL_SECONDS },
      );
      let next = await tx.skilledWorkerService.update({
        where: { id },
        data: {
          version: { increment: 1 }, transportMode: input.transportMode,
          ...(input.selectedPin||options.persistent ? {acceptanceLocation:{
            ...(s.acceptanceLocation && typeof s.acceptanceLocation === "object" && !Array.isArray(s.acceptanceLocation) ? s.acceptanceLocation : {}),
            ...(input.selectedPin ? {trackingPin:{source:"PIN",...input.selectedPin,selectedAt:new Date().toISOString(),trackingVersion:t.version}} : {}),
            ...(options.persistent ? {trackingStarted:{at:started?.at??new Date().toISOString(),authSessionId:session.sessionId,autoResume:true}} : {}),
          }} : {}),
        },
      });
      if(options.persistent&&next.status==="ACCEPTED")next=await transition(tx,next,"EN_ROUTE",session.userId,{enRouteAt:new Date()});
      if(input.initialFix)next=await releaseArrivalOtp(tx,next,input.initialFix);
      await notice(
        tx,
        next,
        "service:tracking:resumed",
        [s.requesterId, s.workerId],
        false,
      );
    },
    { timeout: 10000 },
  );
  void recalculateRoute(id, true).catch(() => {});
}
const missingTracking = () =>
  new ApiError(
    403,
    "TRACKING_UNAVAILABLE",
    "Live tracking is not available for this service.",
  );
export const pauseSchema = z.union([
  z.object({}).strict(),
  z
    .object({
      trackingId: z.string().uuid(),
      trackingVersion: z.number().int().positive(),
      publisherKey: z.string().uuid(),
    })
    .strict(),
]);
export async function pauseTracking(
  session: Session,
  id: string,
  expected?: {
    trackingId: string;
    trackingVersion: number;
    publisherKey: string;
  },
) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (
      s.workerId !== session.userId ||
      session.role !== "BLUE_COLLAR_WORKER" ||
      !activeStatuses.includes(s.status)
    )
      throw missingTracking();
    if (expected) {
      const t = await tx.skilledServiceTracking.findUnique({
        where: { serviceId: id },
      });
      if (
        !t ||
        t.id !== expected.trackingId ||
        t.version !== expected.trackingVersion ||
        t.publisherHash !== digest(expected.publisherKey)
      )
        return;
    }
    await stopTracking(tx, id);
    const next = await tx.skilledWorkerService.update({
      where: { id },
      data: { version: { increment: 1 },...(trackingStart(s.acceptanceLocation)?{acceptanceLocation:{...(s.acceptanceLocation as Record<string,import("@prisma/client").Prisma.InputJsonValue>),trackingStarted:{...trackingStart(s.acceptanceLocation)!,autoResume:false}}}:{}) },
    });
    await notice(
      tx,
      next,
      "service:tracking:paused",
      [s.workerId, s.requesterId],
      false,
      "Live location temporarily unavailable. The worker paused sharing.",
    );
  });
}
export async function trackingSnapshot(
  session: Session,
  id: string,
  workerNavigation = false,
): Promise<ServiceTrackingSnapshot> {
  // Never hold a service row lock while waiting for Redis. Authorization and
  // tracking-version checks below still fence cached values against revocation.
  let cached: (string | null)[] = [null, null, null];
  try {
    const redis = await serviceRedis();
    cached = await redis.mGet([
      pointKey(id),
      routeKey(id),
      "tpp:skilled:route-unavailable:" + id,
    ]);
  } catch {
    // An unavailable cache yields OFFLINE after the database authorization check.
  }
  const snapshot: ServiceTrackingSnapshot = await db.$transaction(
    async (tx) => {
      const s = await locked(tx, id, session);
      if (
        s.requesterId !== session.userId &&
        !(
          workerNavigation &&
          s.workerId === session.userId &&
          session.role === "BLUE_COLLAR_WORKER"
        )
      )
        throw missingTracking();
      const base = {
        serviceId: id,
        reference: s.reference,
        version: s.version,
        serverTimestamp: Date.now(),
        arrivalRadiusMeters:env.SKILLED_WORKER_ARRIVAL_RADIUS_METERS,
        arrivalDetectedAt:serviceArrival(s.acceptanceLocation)?.detectedAt??null,
        routingStarted:Boolean(s.enRouteAt||trackingStart(s.acceptanceLocation)?.autoResume),
      };
      if (!activeStatuses.includes(s.status) || s.mode !== "INSTANT")
        return { ...base, trackingStatus: "STOPPED" };
      if (!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)
        return { ...base, trackingStatus: "PAUSED" };
      const t = await tx.skilledServiceTracking.findUnique({
        where: { serviceId: id },
      });
      if (t?.status !== "ACTIVE") return { ...base, trackingStatus: "PAUSED" };
      const publisher = await tx.session.findFirst({
        where: {
          id: t.authSessionId,
          userId: s.workerId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          activeRole: "BLUE_COLLAR_WORKER",
          user: { status: "ACTIVE", role: "BLUE_COLLAR_WORKER" },
        },
      });
      if (!publisher) {
        await stopTracking(tx, id);
        return { ...base, trackingStatus: "OFFLINE" };
      }
      // Keep the authorized acceptance pin available while the first GPS fix
      // is being acquired. It remains explicitly separate from a live point.
      const activeBase={...base,startingOrigin:selectedServiceOrigin(s.acceptanceLocation,1)};
      const selectedOrigin=selectedServiceOrigin(s.acceptanceLocation, t.version);
      if(selectedOrigin) {
        const route=cached[1] ? JSON.parse(cached[1]) : null;
        const usable=base.routingStarted && route?.trackingVersion===t.version && route.originSource===selectedOrigin.source && Date.now()-route.calculatedAt<=env.SKILLED_WORKER_LOCATION_TTL_SECONDS*1000;
        return {...activeBase,trackingStatus:selectedOrigin.source==="PIN" ? "SELECTED_PIN" : "SELECTED_ADDRESS",selectedOrigin,routingStatus:usable ? "AVAILABLE" : "UNAVAILABLE",...(usable ? {route:{...route,currentSpeed:null}} : {})};
      }
      try {
        const [raw, routeRaw, routingFailure] = cached,
          p: StoredPoint | null = raw ? JSON.parse(raw) : null;
        if (!p || p.trackingId !== t.id || p.trackingVersion !== t.version){
          const origin=activeBase.startingOrigin,route=routeRaw?JSON.parse(routeRaw):null;
          const usable=base.routingStarted&&route?.trackingVersion===t.version&&route.originSource===origin?.source&&Date.now()-route.calculatedAt<=env.SKILLED_WORKER_LOCATION_TTL_SECONDS*1000;
          return {...activeBase,trackingStatus:origin?(origin.source==="PIN"?"SELECTED_PIN":"SELECTED_ADDRESS"):"OFFLINE",...(origin?{selectedOrigin:origin}:{}),routingStatus:usable?"AVAILABLE":"UNAVAILABLE",...(usable?{route:{...route,currentSpeed:null}}:{})};
        }
        const age = Date.now() - p.receivedAt;
        if (age >= env.SKILLED_WORKER_LOCATION_TTL_SECONDS * 1000)
          return { ...activeBase, trackingStatus: "OFFLINE" };
        const { trackingId, trackingVersion, ...point } = p,
          route = routeRaw ? JSON.parse(routeRaw) : null;
        const routingUnavailable = Boolean(routingFailure);
        const status =
          age >= env.SKILLED_WORKER_TRACKING_OFFLINE_MS
            ? "OFFLINE"
            : age >= env.SKILLED_WORKER_TRACKING_STALE_MS
              ? "STALE"
              : "LIVE";
        return {
          ...activeBase,
          trackingStatus: status,
          point,
          ...(routingUnavailable
            ? {
                routingReason:
                  routingFailure === "NO_ROUTE"
                    ? ("NO_ROUTE" as const)
                    : ("UNAVAILABLE" as const),
              }
            : {}),
          ...(route?.calculatedAt
            ? { lastSuccessfulRouteAt: route.calculatedAt }
            : {}),
          routingStatus: route ? (routingUnavailable||status!=="LIVE" ? "STALE" : "AVAILABLE") : "UNAVAILABLE",
          ...(
          base.routingStarted && route?.trackingVersion === trackingVersion &&
          Date.now() - route.calculatedAt <=
            env.SKILLED_WORKER_LOCATION_TTL_SECONDS * 1000
            ? { route: { ...route, currentSpeed: point.speed } }
            : {}),
        };
      } catch {
        return { ...activeBase, trackingStatus: "OFFLINE" };
      }
    },
    { maxWait: 5000, timeout: 10000 },
  );
  // Recover routing after the local engine restarts even while a worker is
  // stationary. Authorization finishes first; Redis still gates refresh rate.
  if(snapshot.routingStarted&&(snapshot.trackingStatus==="LIVE"&&snapshot.point || snapshot.selectedOrigin)&&!snapshot.route)
    void recalculateRoute(id).catch(()=>{});
  return snapshot;
}
export async function recalculateRoute(id: string, force = false) {
  const redis = await serviceRedis();
  const s = await db.skilledWorkerService.findUnique({
      where: { id },
      include: { tracking: true },
    }),
    raw = await redis.get(pointKey(id)),
    gps: StoredPoint | null = raw ? JSON.parse(raw) : null;
  const explicitSelected=s?.tracking ? selectedServiceOrigin(s.acceptanceLocation,s.tracking.version) : undefined;
  const currentGps=Boolean(gps&&s?.tracking&&gps.trackingId===s.tracking.id&&gps.trackingVersion===s.tracking.version);
  const selected=explicitSelected??(!currentGps&&s?.tracking?selectedServiceOrigin(s.acceptanceLocation,1):undefined);
  const fromStartingPin=Boolean(selected&&!explicitSelected);
  // A selected pin is an explicit origin, never a fabricated GPS observation.
  const p=selected && s?.tracking ? {
    ...selected, trackingId:s.tracking.id, trackingVersion:s.tracking.version,
    originSource:selected.source, sequence:0, accuracy:0, speed:null,
  } : gps ? {...gps,originSource:"GPS" as const} : null;
  if (
    !s ||
    !(s.enRouteAt||trackingStart(s.acceptanceLocation)?.autoResume) ||
    s.transportMode !== "DRIVE" ||
    !activeStatuses.includes(s.status) ||
    s.tracking?.status !== "ACTIVE" ||
    !p ||
    p.trackingId !== s.tracking.id ||
    p.trackingVersion !== s.tracking.version ||
    s.latitude === null ||
    s.longitude === null ||
    ("receivedAt" in p && Date.now() - p.receivedAt > env.SKILLED_WORKER_TRACKING_STALE_MS)
  )
    return;
  const cached = await redis.get(routeKey(id));
  const previous: (ServiceRoute&{origin?:{latitude:number;longitude:number}}) | null = cached ? JSON.parse(cached) : null;
  const deviation =
    previous &&
    ((previous.origin&&metres(p,previous.origin)>=20)||deviatedFromRoute(p, previous.geometry));
  const interval =
    force || deviation || !previous ? 2000 : Math.min(env.SKILLED_WORKER_ROUTE_REFRESH_MS,30000);
  // Coalesce moving origins without delaying a changed road route for a minute.
  const requestedAt = Date.now();
  const allowed = await redis.eval(
    "local last=tonumber(redis.call('GET',KEYS[1])); if last and tonumber(ARGV[1])-last<tonumber(ARGV[2]) then return 0 end; redis.call('SET',KEYS[1],ARGV[1],'PX',tonumber(ARGV[2])*2); return 1",
    {
      keys: ["tpp:skilled:route-lock:" + id],
      arguments: [String(requestedAt), String(interval)],
    },
  );
  if (!allowed) return;
  // Shared quota cap and per-service lock prevent paid route calls on every GPS update.
  await serviceRate("routes:" + s.tenantId, 60, 60);
  let providerRoute: Awaited<ReturnType<typeof osrmProvider.route>> | undefined;
  let routingReason: "NO_ROUTE" | "UNAVAILABLE" = "UNAVAILABLE";
  try {
    providerRoute = await osrmProvider.route(p, {
      latitude: s.latitude,
      longitude: s.longitude,
    });
  } catch (error) {
    routingReason = (error as { noRoute?: boolean }).noRoute
      ? "NO_ROUTE"
      : "UNAVAILABLE";
  }
  const calculatedAt = Date.now();
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SkilledWorkerService" WHERE id=${id} FOR UPDATE`;
    const current = await tx.skilledWorkerService.findUnique({
      where: { id },
      include: { tracking: true },
    });
    if (
      !current ||
      !activeStatuses.includes(current.status) ||
      current.tracking?.status !== "ACTIVE" ||
      current.tracking.id !== p.trackingId ||
      current.tracking.version !== p.trackingVersion ||
      (await redis.get("tpp:skilled:route-lock:" + id)) !== String(requestedAt)
    )
      return;
    const newestPointRaw = await redis.get(pointKey(id));
    const newestPoint: StoredPoint | null = newestPointRaw
      ? JSON.parse(newestPointRaw)
      : null;
    const currentSelected=selectedServiceOrigin(current.acceptanceLocation,current.tracking.version)??(fromStartingPin&&(!newestPoint||newestPoint.trackingId!==current.tracking.id||newestPoint.trackingVersion!==current.tracking.version)?selectedServiceOrigin(current.acceptanceLocation,1):undefined);
    if (selected ? !currentSelected || currentSelected.latitude!==selected.latitude || currentSelected.longitude!==selected.longitude : (
      !newestPoint ||
      newestPoint.trackingId !== p.trackingId ||
      newestPoint.trackingVersion !== p.trackingVersion ||
      Date.now() - newestPoint.receivedAt >
        env.SKILLED_WORKER_TRACKING_STALE_MS ||
      (newestPoint.sequence > p.sequence &&
        metres(newestPoint, p) >
          Math.max(100, newestPoint.accuracy + p.accuracy))
    )) {
      await redis.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end; return 0",
        {
          keys: ["tpp:skilled:route-lock:" + id],
          arguments: [String(requestedAt)],
        },
      );
      return;
    }
    const latestRouteRaw = await redis.get(routeKey(id));
    if (
      latestRouteRaw &&
      JSON.parse(latestRouteRaw).originSequence > p.sequence
    )
      return;
    if (!providerRoute) {
      await redis.set("tpp:skilled:route-unavailable:" + id, routingReason, {
        EX: env.SKILLED_WORKER_LOCATION_TTL_SECONDS,
      });
      serviceDispatch("service:" + id, "service:eta:updated", {
        serviceId: id,
        reference: current.reference,
        version: current.version,
        serverTimestamp: Date.now(),
        routingStatus: "UNAVAILABLE",
        routingReason,
      });
      return;
    }
    const snapshot: ServiceRoute = {
      ...providerRoute,
      estimatedArrivalAt: calculatedAt + providerRoute.etaSeconds * 1000,
      calculatedAt,
      lastSuccessfulAt: calculatedAt,
      routingStatus: "AVAILABLE",
      routingMode: "DRIVE",
      currentSpeed: newestPoint?.speed ?? null,
    };
    await redis.del("tpp:skilled:route-unavailable:" + id);
    await redis.set(
      routeKey(id),
      JSON.stringify({
        ...snapshot,
        trackingVersion: p.trackingVersion,
        originSequence: p.sequence,
        originSource:p.originSource,
        origin:{latitude:p.latitude,longitude:p.longitude},
      }),
      { EX: env.SKILLED_WORKER_LOCATION_TTL_SECONDS },
    );
    serviceDispatch("service:" + id, "service:eta:updated", {
      serviceId: id,
      reference: current.reference,
      version: current.version,
      serverTimestamp: Date.now(),
      route: snapshot,
    });
  });
}
export async function pauseSessionTracking(authSessionId: string) {
  const rows = await db.skilledServiceTracking.findMany({
    where: { authSessionId, status: "ACTIVE" },
    include: { service: true },
  });
  for (const row of rows) {
    const user = await db.user.findUnique({
      where: { id: row.service.workerId },
    });
    if (user)
      await pauseTracking(
        {
          sessionId: authSessionId,
          userId: user.id,
          tenantId: user.tenantId,
          role: "BLUE_COLLAR_WORKER",
          name: user.fullName,
        },
        row.serviceId,
      ).catch(() => {});
  }
}
