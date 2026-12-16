import { Router, type Router as ExpressRouter } from "express";
import { Prisma } from "@prisma/client";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { skilledServiceStatuses } from "@the-property-pillar/contracts";
import { env } from "../config/env.js";
import { prisma as db } from "../database/prisma.js";
import { sendSuccess } from "../helpers/api-response.js";
import { parseInput } from "../helpers/parse-input.js";
import {
  requireSession,
  requireRole,
} from "../middleware/session.middleware.js";
import { asyncHandler } from "../utils/async-handler.js";
import { ApiError } from "../utils/api-error.js";
import {
  createService,
  createServiceSchema,
  serviceSnapshot,
  acceptanceSchema,
  acceptService,
  cancelService,
  rejectService,
  progressService,
  completionOtp,
  completeService,
  changeServiceMode,
} from "./service.js";
import { activeStatuses, isCustomerRole,fixSchema } from "./security.js";
import {
  pauseTracking,
  pauseSchema,
  resumeSchema,
  resumeTracking,
  trackingSnapshot,
  startSchema,publishSchema,publishLocation,
} from "./tracking.js";
import { deliverServiceEvents } from "./delivery.js";
import { routingHealth } from "./routing-provider.js";
import { submitServiceReview } from "./reviews.js";
import {workerContact} from "./worker-contact.js";
import {rememberedLocationSchema,rememberLocation} from "./private-location.js";
import {cardEstimates} from "./card-estimates.js";
import {trackingStart} from "./tracking-start.js";
export const skilledServices: ExpressRouter = Router();
const wake = () => {
  if (env.NODE_ENV !== "test") void deliverServiceEvents().catch(() => {});
};
skilledServices.get("/capabilities", (_req, res) =>
  sendSuccess(res, {
    serviceAvailable: Boolean(env.SERVICE_OTP_SECRET),
    instantAvailable: Boolean(
      env.SERVICE_OTP_SECRET &&
      env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED &&
      env.REDIS_URL,
    ),
    routingProvider: "osrm",
    supportedModes: ["DRIVE"],
    traffic: false,
    heartbeatInterval: env.SKILLED_WORKER_HEARTBEAT_INTERVAL_MS,
    gpsInterval: env.SKILLED_WORKER_GPS_INTERVAL_MS,
    staleMs: env.SKILLED_WORKER_TRACKING_STALE_MS,
    offlineMs: env.SKILLED_WORKER_TRACKING_OFFLINE_MS,
    locationTtl: env.SKILLED_WORKER_LOCATION_TTL_SECONDS,
    gpsTargetAccuracy:env.SKILLED_WORKER_GPS_TARGET_ACCURACY_METERS,
    gpsMaxAccuracy:env.SKILLED_WORKER_GPS_MAX_ACCURACY_METERS,
    gpsTrackingMaxAccuracy:env.SKILLED_WORKER_TRACKING_MAX_ACCURACY_METERS,
    gpsMaxAge:env.SKILLED_WORKER_GPS_MAX_AGE_MS,
  }),
);
skilledServices.use(requireSession);
skilledServices.use((_req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
  });
  next();
});
skilledServices.use(
  rateLimit({
    windowMs: 60000,
    limit: 90,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => req.session!.userId,
    skip: () => env.NODE_ENV === "test",
    message: {
      error: {
        code: "SERVICE_RATE_LIMIT",
        message: "Please wait briefly before retrying.",
      },
    },
  }),
);
skilledServices.get("/private-location",asyncHandler(async(req,res)=>{
 const user=await db.user.findFirst({where:{id:req.session!.userId,tenantId:req.session!.tenantId},select:{privateLocation:true}});
 const location=user?.privateLocation as {expiresAt?:number}|null;
 if(location&&Number(location.expiresAt)<=Date.now())await db.user.update({where:{id:req.session!.userId},data:{privateLocation:Prisma.DbNull}});
 sendSuccess(res,location&&Number(location.expiresAt)>Date.now()?location:null);
}));
skilledServices.put("/private-location",asyncHandler(async(req,res)=>{
 const input=parseInput(rememberedLocationSchema,req.body);
 await db.$transaction(tx=>rememberLocation(tx,req.session!.userId,input));sendSuccess(res,{saved:true});
}));
skilledServices.patch("/private-location",asyncHandler(async(req,res)=>{
 const labels=parseInput(z.object({address:z.string().trim().min(8).max(1000),city:z.string().trim().min(2).max(120),locality:z.string().trim().max(200)}).strict(),req.body);
 await db.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${req.session!.userId} FOR UPDATE`;
  const user=await tx.user.findUniqueOrThrow({where:{id:req.session!.userId},select:{privateLocation:true}}),location=user.privateLocation as Prisma.JsonObject|null;
  if(!location||Number(location.expiresAt)<=Date.now())throw new ApiError(422,"PROFILE_LOCATION_REQUIRED","Pick your current location before saving its address.");
  await tx.user.update({where:{id:req.session!.userId},data:{privateLocation:{...location,...labels}}});
 });sendSuccess(res,{saved:true});
}));
skilledServices.delete("/private-location",asyncHandler(async(req,res)=>{
 await db.user.update({where:{id:req.session!.userId},data:{privateLocation:Prisma.DbNull}});sendSuccess(res,{cleared:true});
}));
skilledServices.get("/active-publisher",requireRole("BLUE_COLLAR_WORKER"),asyncHandler(async(req,res)=>{
  const session=req.session!;
  const rows=await db.skilledWorkerService.findMany({where:{tenantId:session.tenantId,workerId:session.userId,mode:"INSTANT",status:{in:activeStatuses}},orderBy:{acceptedAt:"desc"},take:2});
  const current=rows.find(row=>{const start=trackingStart(row.acceptanceLocation);return start?.autoResume&&start.authSessionId===session.sessionId;});
  sendSuccess(res,{service:current?await serviceSnapshot(session,current.id):null});
}));
skilledServices.get("/worker-states",asyncHandler(async(req,res)=>{
 if(!isCustomerRole(req.session!.role)){sendSuccess(res,{items:[]});return;}
 const ids=z.string().max(12000).parse(req.query.workers??"").split(",").filter(Boolean);
 if(ids.length>100)throw new ApiError(422,"WORKER_LIMIT","Request at most 100 worker states.");
 const rows=await db.skilledWorkerService.findMany({where:{tenantId:req.session!.tenantId,requesterId:req.session!.userId,workerId:{in:ids}},orderBy:[{createdAt:"desc"},{id:"desc"}],distinct:["workerId"],select:{id:true,workerId:true,status:true,mode:true,contactOnly:true,createdAt:true,acceptedAt:true,version:true,tracking:{select:{id:true,version:true,status:true}}}});
 const reviews=await db.advertiserReview.findMany({where:{tenantId:req.session!.tenantId,reviewerId:req.session!.userId,advertiserId:{in:ids}},select:{advertiserId:true}});
 const estimates=await cardEstimates(rows.flatMap(row=>row.mode==="INSTANT"&&["ACCEPTED","EN_ROUTE"].includes(row.status)&&row.tracking?.status==="ACTIVE"?[{id:row.id,trackingId:row.tracking.id,trackingVersion:row.tracking.version}]:[]));
 sendSuccess(res,{items:rows.map(row=>({...row,tracking:undefined,eta:estimates.get(row.id),trackingAvailable:row.mode==="INSTANT"&&["ACCEPTED","EN_ROUTE","ARRIVED"].includes(row.status)&&row.tracking?.status==="ACTIVE",reviewSubmitted:reviews.some(review=>review.advertiserId===row.workerId)}))});
}));
skilledServices.post("/contact",asyncHandler(async(req,res)=>{
 const body=parseInput(z.object({workerId:z.string().min(1).max(100),source:z.enum(["HIRE","CALL","SHOW_NUMBER"]),idempotencyKey:z.string().uuid(),request:z.record(z.unknown()).optional(),useProfile:z.boolean().optional(),phoneOnly:z.boolean().optional(),deviceLocation:fixSchema.optional()}).strict(),req.body);
 const request=body.request?parseInput(createServiceSchema,{...body.request,workerId:body.workerId,idempotencyKey:body.idempotencyKey,contactSource:body.source}):undefined;
 const result=await workerContact(req.session!,body.workerId,body.source,body.idempotencyKey,request,body.useProfile?{deviceLocation:body.deviceLocation}:undefined,body.phoneOnly===true);wake();sendSuccess(res,result);
}));
skilledServices.get(
  "/admin/summary",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const [counts, deliveryFailures, pendingDelivery, failedDeliveries] =
      await Promise.all([
        db.skilledWorkerService.groupBy({
          by: ["status"],
          where: { tenantId: req.session!.tenantId },
          _count: { _all: true },
        }),
        db.skilledServiceDelivery.count({
          where: {
            service: { tenantId: req.session!.tenantId },
            failedAt: { not: null },
          },
        }),
        db.skilledServiceDelivery.count({
          where: {
            service: { tenantId: req.session!.tenantId },
            sendEmail: true,
            mailSentAt: null,
            failedAt: null,
          },
        }),
        db.skilledServiceDelivery.findMany({
          where: {
            service: { tenantId: req.session!.tenantId },
            failedAt: { not: null },
          },
          take: 20,
          orderBy: { failedAt: "desc" },
          select: {
            id: true,
            eventName: true,
            attempts: true,
            failedAt: true,
            service: { select: { reference: true } },
          },
        }),
      ]);
    sendSuccess(res, {
      counts: Object.fromEntries(
        counts.map((row) => [row.status, row._count._all]),
      ),
      deliveryFailures,
      pendingDelivery,
      failedDeliveries,
      activeTracking: await db.skilledServiceTracking.count({
        where: {
          status: "ACTIVE",
          service: {
            tenantId: req.session!.tenantId,
            status: { in: ["ACCEPTED", "EN_ROUTE"] },
          },
        },
      }),
      routing: await routingHealth(),
    });
  }),
);
skilledServices.get(
  "/admin/reviews",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const items = await db.advertiserReview.findMany({
      where: {
        tenantId: req.session!.tenantId,
        advertiser: { role: "BLUE_COLLAR_WORKER" },
      },
      take: 50,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        stars: true,
        body: true,
        hiddenAt: true,
        createdAt: true,
        advertiser: { select: { fullName: true } },
        reviewer: { select: { fullName: true } },
      },
    });
    sendSuccess(res, { items });
  }),
);
skilledServices.patch(
  "/admin/reviews/:id",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const input = parseInput(
        z
          .object({
            hidden: z.boolean(),
            reason: z.string().trim().min(3).max(500),
          })
          .strict(),
        req.body,
      ),
      review = await db.advertiserReview.findFirst({
        where: {
          id: String(req.params.id),
          tenantId: req.session!.tenantId,
          advertiser: { role: "BLUE_COLLAR_WORKER" },
        },
      });
    if (!review)
      throw new ApiError(404, "REVIEW_NOT_FOUND", "Review not found.");
    await db.$transaction(async (tx) => {
      await tx.advertiserReview.update({
        where: { id: review.id },
        data: { hiddenAt: input.hidden ? new Date() : null },
      });
      await tx.workspaceEvent.create({
        data: {
          tenantId: review.tenantId,
          itemId: review.inquiryId,
          actorId: req.session!.userId,
          action: "INTERNAL_NOTE",
          metadata: {
            text: "Review visibility changed: " + input.reason,
            reviewId: review.id,
          },
        },
      });
    });
    sendSuccess(res, { saved: true });
  }),
);
skilledServices.post(
  "/admin/deliveries/:id/retry",
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const changed = await db.skilledServiceDelivery.updateMany({
      where: {
        id: String(req.params.id),
        service: { tenantId: req.session!.tenantId },
        failedAt: { not: null },
      },
      data: {
        failedAt: null,
        nextAttempt: new Date(),
        leaseUntil: null,
        attempts: 0,
      },
    });
    if (!changed.count)
      throw new ApiError(
        404,
        "DELIVERY_NOT_FOUND",
        "Failed delivery not found.",
      );
    wake();
    sendSuccess(res, { queued: true });
  }),
);
skilledServices.post(
  "/",
  asyncHandler(async (req, res) => {
    const result = await createService(
      req.session!,
      parseInput(createServiceSchema, req.body),
    );
    wake();
    sendSuccess(
      res,
      await serviceSnapshot(req.session!, result.id),
      result.duplicate ? 200 : 201,
    );
  }),
);
const listQuery = z.object({
  q: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  status: z.enum(["ALL", "ACTIVE", ...skilledServiceStatuses]).default("ALL"),
});
skilledServices.get(
  ["/my-requests", "/received-requests", "/admin/requests"],
  asyncHandler(async (req, res) => {
    const session = req.session!,
      q = parseInput(listQuery, req.query),
      admin = req.path === "/admin/requests" && session.role === "ADMIN",
      received = req.path === "/received-requests";
    if (req.path === "/admin/requests" && !admin)
      throw new ApiError(
        403,
        "SERVICE_ROLE_FORBIDDEN",
        "Administrator access is required.",
      );
    if (
      !admin &&
      (received
        ? session.role !== "BLUE_COLLAR_WORKER"
        : !isCustomerRole(session.role))
    )
      throw new ApiError(
        403,
        "SERVICE_ROLE_FORBIDDEN",
        "This service section is unavailable for your active role.",
      );
    const scope: Prisma.SkilledWorkerServiceWhereInput = {
        tenantId: session.tenantId,
        ...(q.q
          ? {
              OR: [
                { workType: { contains: q.q, mode: "insensitive" as const } },
                {
                  worker: {
                    fullName: { contains: q.q, mode: "insensitive" as const },
                  },
                },
                {
                  requester: {
                    fullName: { contains: q.q, mode: "insensitive" as const },
                  },
                },
              ],
            }
          : {}),
        ...(admin
          ? {}
          : received
            ? { workerId: session.userId }
            : { requesterId: session.userId }),
      },
      where = {
        ...scope,
        ...(q.status === "ALL"
          ? {}
          : {
              status: q.status === "ACTIVE" ? { in: activeStatuses } : q.status,
            }),
      };
    const [total, rows, counts] = await db.$transaction([
      db.skilledWorkerService.count({ where }),
      db.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT s.id FROM "SkilledWorkerService" s JOIN "User" worker ON worker.id=s."workerId" JOIN "User" requester ON requester.id=s."requesterId" WHERE s."tenantId"=${session.tenantId} AND (${admin} OR (${received} AND s."workerId"=${session.userId}) OR (${!received && !admin} AND s."requesterId"=${session.userId})) AND (${q.q === ""} OR s."workType" ILIKE ${"%" + q.q + "%"} OR worker."fullName" ILIKE ${"%" + q.q + "%"} OR requester."fullName" ILIKE ${"%" + q.q + "%"}) AND ${q.status === "ALL" ? Prisma.sql`true` : q.status === "ACTIVE" ? Prisma.sql`s.status IN ('ACCEPTED','EN_ROUTE','ARRIVED')` : Prisma.sql`s.status=${q.status}`} ORDER BY CASE WHEN s.status IN ('ACCEPTED','EN_ROUTE','ARRIVED') THEN 0 WHEN s.status='PENDING' THEN 1 ELSE 2 END,s."createdAt" DESC,s.id DESC LIMIT 12 OFFSET ${(q.page - 1) * 12}`,
      ),
      db.skilledWorkerService.groupBy({
        by: ["status"],
        where: scope,
        orderBy: { status: "asc" },
        _count: { _all: true },
      }),
    ]);
    sendSuccess(res, {
      total,
      counts: Object.fromEntries(
        counts.map((row) => {
          if (
            !row._count ||
            typeof row._count !== "object" ||
            typeof row._count._all !== "number"
          )
            throw new Error("Invalid service count aggregation");
          return [row.status, row._count._all];
        }),
      ),
      serverTimestamp: Date.now(),
      page: q.page,
      pageSize: 12,
      items: await Promise.all(
        rows.map((row) => serviceSnapshot(session, row.id, admin)),
      ),
    });
  }),
);
skilledServices.get(
  "/:id/navigation",
  asyncHandler(async (req, res) => {
    if (req.session!.role !== "BLUE_COLLAR_WORKER")
      throw new ApiError(
        403,
        "NAVIGATION_FORBIDDEN",
        "This navigation view is only for the assigned worker.",
      );
    sendSuccess(
      res,
      await trackingSnapshot(req.session!, String(req.params.id), true),
    );
  }),
);
skilledServices.get(
  "/:id",
  asyncHandler(async (req, res) =>
    sendSuccess(
      res,
      await serviceSnapshot(
        req.session!,
        String(req.params.id),
        req.session!.role === "ADMIN",
      ),
    ),
  ),
);
skilledServices.get(
  "/:id/tracking",
  asyncHandler(async (req, res) =>
    sendSuccess(
      res,
      await trackingSnapshot(req.session!, String(req.params.id)),
    ),
  ),
);
skilledServices.get(
  "/:id/completion-otp",
  asyncHandler(async (req, res) =>
    sendSuccess(res, await completionOtp(req.session!, String(req.params.id))),
  ),
);
const reasonSchema = z
  .object({ reason: z.string().trim().min(3).max(1000) })
  .strict();
const reviewSchema = z
  .object({
    stars: z.number().int().min(1).max(5),
    body: z.string().trim().min(10).max(2000),
  })
  .strict();
for (const action of [
  "accept",
  "reject",
  "en-route",
  "arrived",
  "cancel",
  "complete",
  "tracking/resume",
  "start",
  "tracking/connect",
  "tracking/location",
  "tracking/test-location",
  "tracking/pause",
  "completion-otp/regenerate",
  "mode",
  "review",
]) {
  skilledServices.post(
    "/:id/" + action,
    asyncHandler(async (req, res) => {
      const session = req.session!,
        id = String(req.params.id);
      if (action === "accept") {
        await acceptService(
          session,
          id,
          parseInput(acceptanceSchema, req.body),
        );
      } else if (action === "reject")
        await rejectService(
          session,
          id,
          parseInput(reasonSchema, req.body).reason,
        );
      else if (action === "cancel")
        await cancelService(
          session,
          id,
          parseInput(reasonSchema, req.body).reason,
        );
      else if (action === "en-route" || action === "arrived")
        await progressService(
          session,
          id,
          action === "en-route" ? "EN_ROUTE" : "ARRIVED",
        );
      else if (action === "complete")
        await completeService(
          session,
          id,
          parseInput(
            z.object({ code: z.string().regex(/^\d{6}$/) }).strict(),
            req.body,
          ).code,
        );
      else if(action==="start"||action==="tracking/connect")
        await resumeTracking(session,id,parseInput(startSchema,req.body),{persistent:true,reconnect:action==="tracking/connect"});
      else if(action==="tracking/location"){
        const input=parseInput(publishSchema,{...req.body,serviceId:id});
        await publishLocation(session,input);
        sendSuccess(res,{received:true,sequence:input.fix.sequence,serverTimestamp:Date.now()});return;
      }
      else if(action==="tracking/test-location"){
        if(!env.locationTestingEnabled)throw new ApiError(404,"NOT_FOUND","Not found.");
        const input=parseInput(z.object({trackingId:z.string().uuid(),trackingVersion:z.number().int().positive(),publisherKey:z.string().uuid(),latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),sequence:z.number().int().positive().max(Number.MAX_SAFE_INTEGER)}).strict(),req.body);
        const fix={latitude:input.latitude,longitude:input.longitude,accuracy:1,speed:null,heading:null,deviceAt:Date.now(),sequence:input.sequence};
        await publishLocation(session,{serviceId:id,trackingId:input.trackingId,trackingVersion:input.trackingVersion,publisherKey:input.publisherKey,fix},{test:true});
        sendSuccess(res,{received:true,source:"TEST",sequence:input.sequence});return;
      }
      else if (action === "tracking/resume")
        await resumeTracking(session, id, parseInput(resumeSchema, req.body));
      else if (action === "tracking/pause") {
        const fence = parseInput(pauseSchema, req.body ?? {});
        await pauseTracking(
          session,
          id,
          "trackingId" in fence ? fence : undefined,
        );
      } else if (action === "completion-otp/regenerate") {
        const otp = await completionOtp(session, id, true);
        sendSuccess(res, otp);
        return;
      } else if (action === "mode")
        await changeServiceMode(
          session,
          id,
          parseInput(
            z
              .object({
                mode: z.enum(["NORMAL", "INSTANT"]),
                consent: z.literal(true),
                latitude: z.number().min(-90).max(90).optional(),
                longitude: z.number().min(-180).max(180).optional(),
                deviceLocation:rememberedLocationSchema.omit({consent:true}).optional(),
              })
              .strict(),
            req.body,
          ),
        );
      else if (action === "review") {
        const input = parseInput(reviewSchema, req.body),
          review = await submitServiceReview(
            session,
            id,
            input.stars,
            input.body,
          );
        wake();
        sendSuccess(res, review, 201);
        return;
      }
      wake();
      sendSuccess(res, await serviceSnapshot(session, id));
    }),
  );
}
