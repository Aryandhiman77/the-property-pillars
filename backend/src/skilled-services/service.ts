import {requireVerifiedContact} from "../services/contact-verification.js";
import { randomUUID } from "node:crypto";
import { Prisma, type SkilledWorkerService } from "@prisma/client";
import { z } from "zod";
import { selectedServiceOrigin } from "./selected-origin.js";
import {arrivalEvidence,completionCodeReady,serviceArrival} from "./arrival.js";
import {assertWorkerAvailabilityPreference} from "../profiles/worker-options.js";
import {trackingStart} from "./tracking-start.js";
import { trackingFixSchema } from "./security.js";
import {addressText,missingServiceAddressFields} from "@the-property-pillar/contracts";
import {
  normalizeContactPhone,
  type SkilledService,
  type SkilledServiceStatus,
  type WorkerContactSource,
} from "@the-property-pillar/contracts";
import { prisma as db } from "../database/prisma.js";
import { env } from "../config/env.js";
import type { AuthSessionContext as Session } from "../types/auth.js";
import { ApiError } from "../utils/api-error.js";
import {
  activeStatuses,
  unresolvedStatuses,
  digest,
  isCustomerRole,
  issueOtp,
  matchesOtp,
  otpCode,
  otpSecret,
  fixSchema,
  validateFix,
  metres,
  type Fix,
} from "./security.js";
import { clearLocation, pointKey, serviceRedis } from "./runtime.js";
import {syncWorkerAvailability} from "./availability.js";
import {rememberLocation,validateInitialLocation} from "./private-location.js";
export type Tx = Prisma.TransactionClient;
export const conflict = () =>
  new ApiError(
    409,
    "SERVICE_CONFLICT",
    "This service has changed. Reload it before continuing.",
  );
export const missing = () =>
  new ApiError(404, "SERVICE_NOT_FOUND", "Service request not found.");
export function participant(s: SkilledWorkerService, session: Session) {
  if (
    s.tenantId !== session.tenantId ||
    ![s.requesterId, s.workerId].includes(session.userId) ||
    session.role === "ADMIN"
  )
    throw missing();
}
export async function locked(tx: Tx, id: string, session: Session) {
  // All mutations take the same worker -> service lock order, including OTP
  // completion and cancellation, so availability cannot race with acceptance.
  await tx.$queryRaw`SELECT "profileId" FROM "WorkerProfile" WHERE "profileId" IN (SELECT "workerProfileId" FROM "SkilledWorkerService" WHERE id=${id} AND "tenantId"=${session.tenantId} AND ("workerId"=${session.userId} OR "requesterId"=${session.userId})) FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "SkilledWorkerService" WHERE id=${id} AND "tenantId"=${session.tenantId} FOR UPDATE`;
  const s = await tx.skilledWorkerService.findUnique({ where: { id } });
  if (!s) throw missing();
  participant(s, session);
  return s;
}
export async function notice(
  tx: Tx,
  s: SkilledWorkerService,
  eventName: string,
  recipients: string[],
  sendEmail = true,
  message?: string,
) {
  const people = await tx.user.findMany({
    where: { id: { in: [s.workerId, s.requesterId] } },
    select: { id: true, fullName: true },
  });
  const workerName =
    people.find((person) => person.id === s.workerId)?.fullName ||
    "Skilled worker";
  for (const recipientId of [...new Set(recipients)]) {
    const event = await tx.workspaceEvent.create({
      data: {
        tenantId: s.tenantId,
        itemId: s.id,
        actorId: null,
        action: "SKILLED_SERVICE_NOTICE",
        toStatus: s.status,
        metadata: {
          recipientId,
          serviceId: s.id,
          reference: s.reference,
          eventName,
          version: s.version,
          message:
            message ??
            `${s.workType} · ${workerName} · ${s.status.replaceAll("_", " ").toLowerCase()}`,
          title:eventName==="service:completion-code:ready"?"Your service completion OTP is ready":eventName==="service:request:created"?"New service enquiry":eventName==="service:request:accepted"?"Your service request has been accepted":"Service update",
        },
      },
    });
    await tx.skilledServiceDelivery.create({
      data: {
        serviceId: s.id,
        eventId: event.id,
        recipientId,
        eventName,
        sendEmail,
      },
    });
  }
}
export async function transition(
  tx: Tx,
  s: SkilledWorkerService,
  status: string,
  actor: string,
  extra: Prisma.SkilledWorkerServiceUpdateInput = {},
  reason?: string,
) {
  const next = await tx.skilledWorkerService.update({
    where: { id: s.id },
    data: { ...extra, status, version: { increment: 1 } },
  });
  await tx.workspaceItem.update({ where: { id: s.id }, data: { status } });
  await syncWorkerAvailability(tx,next);
  await tx.workspaceEvent.create({
    data: {
      tenantId: s.tenantId,
      itemId: s.id,
      actorId: actor,
      action: "SKILLED_SERVICE_STATUS",
      fromStatus: s.status,
      toStatus: status,
      metadata: reason ? { reason } : {},
    },
  });
  return next;
}
/** Called under the existing worker/service locks: one durable release and
 * customer-only email job, even with concurrent/repeated location updates. */
export async function releaseArrivalOtp(tx:Tx,s:SkilledWorkerService,fix:Fix,source:"GPS"|"TEST"="GPS") {
  if(s.mode!=="INSTANT"||!["ACCEPTED","EN_ROUTE"].includes(s.status)||s.otpUsedAt||serviceArrival(s.acceptanceLocation))return s;
  const arrival=arrivalEvidence(fix,s,env.SKILLED_WORKER_ARRIVAL_RADIUS_METERS,source);
  if(!arrival)return s;
  const next=await tx.skilledWorkerService.update({where:{id:s.id},data:{
    ...issueOtp(s),version:{increment:1},acceptanceLocation:{
      ...(s.acceptanceLocation&&typeof s.acceptanceLocation==="object"&&!Array.isArray(s.acceptanceLocation)?s.acceptanceLocation:{}),
      arrival,
    },
  }});
  await notice(tx,next,"service:completion-code:ready",[s.requesterId],true,source==="TEST"?"The worker's test location has entered the arrival area. Your test service completion OTP is ready.":"Your worker has reached the arrival area. Your service completion OTP is ready. Share it only after the work is complete.");
  return next;
}
export async function stopTracking(tx: Tx, id: string) {
  const tracking = await tx.skilledServiceTracking.updateMany({
    where: { serviceId: id },
    data: {
      status: "PAUSED",
      version: { increment: 1 },
      stoppedAt: new Date(),
    },
  });
  const service=tracking.count?null:await tx.skilledWorkerService.findUnique({where:{id},select:{mode:true}});
  if(tracking.count||service?.mode==="INSTANT")await clearLocation(id);
}

/** Existing message enquiries become the same OTP-protected booking when
 * accepted. They remain NORMAL: no destination/GPS consent is invented. */
export async function acceptWorkerInquiry(session:Session,id:string) {
  if(session.role!=="BLUE_COLLAR_WORKER")throw missing();
  otpSecret();
  try{await db.$transaction(async tx=>{
    const profile=await tx.domainProfile.findFirst({where:{userId:session.userId,role:"BLUE_COLLAR_WORKER",user:{tenantId:session.tenantId,status:"ACTIVE"}},select:{id:true,verification:true,workerProfile:{select:{travel:true,listingContentHash:true}}}});
    const listed=profile&&await tx.workspaceItem.findFirst({where:{tenantId:session.tenantId,ownerId:session.userId,collection:'WORKER_PROFILES',status:{in:['AVAILABLE','BUSY']},publicAt:{not:null}},select:{id:true}});
    if(!profile?.workerProfile||profile.verification==='SUSPENDED'||!listed||!(profile.verification==='VERIFIED'||profile.workerProfile.listingContentHash))throw new ApiError(409,"WORKER_UNAVAILABLE","Your worker profile must be listed and active before accepting.");
    await tx.$queryRaw`SELECT "profileId" FROM "WorkerProfile" WHERE "profileId"=${profile.id} FOR UPDATE`;
    if(await tx.skilledWorkerService.findUnique({where:{id},select:{id:true}}))return;
    await tx.$queryRaw`SELECT id FROM "WorkspaceItem" WHERE id=${id} AND "tenantId"=${session.tenantId} FOR UPDATE`;
    const item=await tx.workspaceItem.findFirst({where:{id,tenantId:session.tenantId,collection:"SERVICE_INQUIRIES",targetUserId:session.userId},include:{owner:{select:{id:true,role:true,fullName:true,phone:true}},parent:{select:{collection:true,data:true}}}});
    if(!item?.owner||item.parent?.collection!=="WORKER_PROFILES"||item.owner.id===session.userId||!isCustomerRole(item.owner.role))throw missing();
    if(!["PENDING","OPEN","CONTACTED","ACCEPTED"].includes(item.status))throw conflict();
    await requireVerifiedContact(tx, session.tenantId, item.owner.id, "hire");
    const data=item.data&&typeof item.data==="object"&&!Array.isArray(item.data)?item.data as Prisma.JsonObject:{};
    const text=(key:string)=>typeof data[key]==="string"?(data[key] as string).trim():"";
    const contactPhone=normalizeContactPhone(text("phone")||item.owner.phone||"");
    if(!contactPhone)throw new ApiError(422,"CONTACT_REQUIRED","A customer contact number is required before accepting this enquiry.");
    const workType=item.title.trim();
    await tx.skilledWorkerService.create({data:{id,tenantId:session.tenantId,reference:"SWS-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+randomUUID().replaceAll("-","").slice(0,12).toUpperCase(),requesterId:item.owner.id,workerId:session.userId,workerProfileId:profile.id,mode:"NORMAL",workType,category:"Skilled worker",destinationAddress:text("destinationAddress")||text("address")||"Address to be confirmed with the customer",city:text("city")||"Location to be confirmed",locality:text("locality"),contactName:text("fullName")||item.owner.fullName,contactPhone,instructions:text("message")||item.description,travelSnapshot:profile.workerProfile.travel===true,serviceKey:digest(workType.toLowerCase().replace(/\s+/g," ")),idempotencyKey:randomUUID(),contentHash:digest("worker-inquiry:"+id)}});
    await tx.workspaceItem.update({where:{id},data:{status:"PENDING",data:{...data,source:"SKILLED_SERVICE"}}});
  });}catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002")throw new ApiError(409,"SERVICE_CONFLICT","A request for this work already exists. Open the existing service request.");
    throw error;
  }
  await acceptService(session,id,{consent:false});
}
const phone = z
  .string()
  .transform((value) => normalizeContactPhone(value))
  .refine(
    (value): value is string => Boolean(value),
    "Enter a valid international contact number.",
  );
export const createServiceSchema = z
  .object({
    workerId: z.string().min(1).max(100),
    addressId:z.string().min(1).max(100).optional(),
    addressUpdatedAt:z.string().datetime().optional(),
    idempotencyKey: z.string().uuid(),
    mode: z.enum(["INSTANT", "NORMAL"]),
    workType: z.string().trim().min(3).max(150),
    description: z.string().trim().min(10).max(4000),
    contactName: z.string().trim().min(2).max(100),
    contactPhone: phone,
    destinationAddress: z.string().trim().min(8).max(1000),
    city: z.string().trim().min(2).max(120),
    locality: z.string().trim().min(2).max(200),
    landmark: z.string().trim().max(300).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    destinationConfirmed: z.boolean(),
    shareAddressConsent: z.boolean(),
    instructions: z.string().trim().max(1500).optional(),
    contactSource:z.enum(["HIRE","CALL","SHOW_NUMBER"]).default("HIRE"),
    deviceLocation:fixSchema.optional(),
    destinationSource:z.enum(["GPS","MANUAL"]).default("MANUAL"),
    rememberLocation:z.boolean().optional(),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      v.mode === "INSTANT" &&
      (!v.destinationConfirmed ||
        !v.shareAddressConsent ||
        (!v.addressId &&
          (v.latitude === undefined || v.longitude === undefined)))
    )
      c.addIssue({
        code: "custom",
        path: ["destinationConfirmed"],
        message:
          "Confirm the service destination pin and consent to share it with your assigned worker.",
      });
    // A saved destination is resolved and checked for ownership/completeness in
    // createService. It is a destination pin, not a fresh customer GPS reading.
    if(v.mode==="INSTANT"&&!v.addressId&&!v.deviceLocation)c.addIssue({code:"custom",path:["deviceLocation"],message:"Choose a saved service address or obtain a fresh device location before requesting instant service."});
    if(v.rememberLocation&&!v.deviceLocation)c.addIssue({code:"custom",path:["deviceLocation"],message:"Obtain a GPS fix before remembering this location."});
    if(!v.destinationConfirmed||!v.shareAddressConsent)c.addIssue({code:"custom",path:["destinationConfirmed"],message:"Confirm the service address and consent to share it with the assigned worker."});
    if(v.destinationSource==="GPS"&&(!v.deviceLocation||v.latitude==null||v.longitude==null||metres(v.deviceLocation,{latitude:v.latitude,longitude:v.longitude})>1))c.addIssue({code:"custom",path:["destinationSource"],message:"An adjusted destination must be labelled as a manually selected pin."});
  });
export async function contactInteraction(tx:Tx,s:SkilledWorkerService,actorId:string,source:WorkerContactSource,key:string){
  const exists=await tx.workspaceEvent.findFirst({where:{tenantId:s.tenantId,itemId:s.id,actorId,action:"SKILLED_SERVICE_CONTACT",metadata:{path:["requestKey"],equals:key}},select:{id:true}});
  if(!exists)await tx.workspaceEvent.create({data:{tenantId:s.tenantId,itemId:s.id,actorId,action:"SKILLED_SERVICE_CONTACT",metadata:{source,requestKey:key}}});
}
export async function createService(
  session: Session,
  input: z.infer<typeof createServiceSchema>,
) {
  if (!isCustomerRole(session.role) || input.workerId === session.userId)
    throw new ApiError(
      403,
      "SERVICE_ROLE_FORBIDDEN",
      "This active account cannot request a skilled worker service.",
    );
  otpSecret();
  if(input.addressId){
    const address=await db.userAddress.findFirst({where:{id:input.addressId,userId:session.userId,tenantId:session.tenantId}});
    if(!address)throw new ApiError(404,"ADDRESS_NOT_FOUND","Choose one of your saved addresses.");
    const missingFields=missingServiceAddressFields(address);
    if(missingFields.length)throw new ApiError(422,"ADDRESS_INCOMPLETE","Complete the missing address details before requesting this service.",Object.fromEntries(missingFields.map(field=>[field.key,[`Enter ${field.label.toLowerCase()}.`]])));
    if(input.addressUpdatedAt&&input.addressUpdatedAt!==address.updatedAt.toISOString())throw new ApiError(409,"ADDRESS_CHANGED","Your selected address has changed. Select it again to confirm the updated address and pin.");
    input={...input,contactName:address.name,contactPhone:address.mobile,destinationAddress:addressText(address),city:address.city,locality:address.addressLine2||address.city,landmark:address.landmark,latitude:address.latitude,longitude:address.longitude,destinationSource:"MANUAL"};
  }
  const contentHash = digest(JSON.stringify(input));
  const previous = await db.skilledWorkerService.findUnique({
    where: {
      tenantId_requesterId_idempotencyKey: {
        tenantId: session.tenantId,
        requesterId: session.userId,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });
  if (previous) {
    if (previous.contentHash !== contentHash) throw conflict();
    return { id: previous.id, duplicate: true };
  }
  try {
    return await db.$transaction(async (tx) => {
      await requireVerifiedContact(tx, session.tenantId, session.userId, "hire");
      const profile = await tx.domainProfile.findFirst({
        where: {
          userId: input.workerId,
          role: "BLUE_COLLAR_WORKER",
          verification:{not:'SUSPENDED'},
          OR:[{verification:'VERIFIED'},{workerProfile:{listingContentHash:{not:null}}}],
          user: {
            tenantId: session.tenantId,
            role: "BLUE_COLLAR_WORKER",
            status: "ACTIVE",
          },
        },
        include: {
          workerProfile: true,
          choices: { where: { field: "trade" }, include: { master: true } },
        },
      });
      const listing =
        profile &&
        (await tx.workspaceItem.findFirst({
          where: {
            tenantId: session.tenantId,
            ownerId: input.workerId,
            collection: "WORKER_PROFILES",
            status: { in: ["AVAILABLE", "BUSY"] },
            publicAt: { not: null },
          },
          select: { id: true },
        }));
      if (!profile?.workerProfile || !listing)
        throw new ApiError(
          404,
          "WORKER_UNAVAILABLE",
          "This worker is not available for service requests.",
        );
      await tx.$queryRaw`SELECT "profileId" FROM "WorkerProfile" WHERE "profileId"=${profile.id} FOR UPDATE`;
      profile.workerProfile = await tx.workerProfile.findUniqueOrThrow({
        where: { profileId: profile.id },
      });
      const unresolved=await tx.skilledWorkerService.findFirst({where:{tenantId:session.tenantId,requesterId:session.userId,workerId:input.workerId,status:{in:unresolvedStatuses}},orderBy:[{acceptedAt:{sort:"desc",nulls:"last"}},{createdAt:"desc"}]});
      if(unresolved&&!unresolved.contactOnly){await contactInteraction(tx,unresolved,session.userId,input.contactSource,input.idempotencyKey);return {id:unresolved.id,duplicate:true};}
      if(input.mode==="INSTANT"){
        assertWorkerAvailabilityPreference(profile.workerProfile.availabilityPreference,input.mode);
        if(!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)throw new ApiError(503,"INSTANT_UNAVAILABLE","Instant service is unavailable. Explicitly choose a normal enquiry.");
        if(!input.addressId&&!input.deviceLocation)throw new ApiError(422,"GPS_REQUIRED","Choose a saved service address or obtain a fresh device location before requesting instant service.");
        if(input.deviceLocation)validateInitialLocation(input.deviceLocation);
        await serviceRedis();
      }
      if (input.mode === "INSTANT" && !profile.workerProfile.travel)
        throw new ApiError(
          409,
          "TRAVEL_UNAVAILABLE",
          "Travel availability changed. Choose a normal enquiry explicitly, or another worker.",
        );
      const id = unresolved?.contactOnly?unresolved.id:randomUUID(),
        reference = unresolved?.contactOnly?unresolved.reference:
          "SWS-" +
          new Date().toISOString().slice(0, 10).replaceAll("-", "") +
          "-" +
          randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
      const enquiryData = {
          id,
          tenantId: session.tenantId,
          collection: "SERVICE_INQUIRIES",
          ownerId: session.userId,
          targetUserId: input.workerId,
          parentId: listing.id,
          title: input.workType,
          description: input.description,
          status: "PENDING",
          data: {
            source: "SKILLED_SERVICE",
            serviceReference: reference,
            workerProfileId: listing.id,
          },
      } satisfies Prisma.WorkspaceItemUncheckedCreateInput;
      if(unresolved?.contactOnly)await tx.workspaceItem.update({where:{id},data:enquiryData});else await tx.workspaceItem.create({data:enquiryData});
      const serviceData = {
          id,
          tenantId: session.tenantId,
          reference,
          requesterId: session.userId,
          workerId: input.workerId,
          workerProfileId: profile.id,
          mode: input.mode,
          workType: input.workType,
          category: profile.choices[0]?.master.name ?? "Skilled worker",
          destinationAddress: input.destinationAddress,
          city: input.city,
          locality: input.locality,
          landmark: input.landmark,
          latitude: input.latitude,
          longitude: input.longitude,
          contactName: input.contactName,
          contactPhone: input.contactPhone!,
          instructions: input.instructions,
          addressConsentAt: input.shareAddressConsent ? new Date() : null,
          travelSnapshot: profile.workerProfile.travel === true,
          serviceKey: digest(input.workType.toLowerCase().replace(/\s+/g, " ")),
          idempotencyKey: input.idempotencyKey,
          contentHash,
          contactWorkflow:true,
          contactOnly:false,
          contactSource:input.contactSource,
          destinationSource:input.destinationSource,
          ...(input.deviceLocation?{customerLocation:{...input.deviceLocation,receivedAt:Date.now(),consentAt:Date.now(),source:"GPS"}}:{}),
      } satisfies Prisma.SkilledWorkerServiceUncheckedCreateInput;
      const s=unresolved?.contactOnly?await tx.skilledWorkerService.update({where:{id},data:{...serviceData,version:{increment:1}}}):await tx.skilledWorkerService.create({data:serviceData});
      if(input.rememberLocation&&input.deviceLocation)await rememberLocation(tx,session.userId,input.deviceLocation);
      await contactInteraction(tx,s,session.userId,input.contactSource,input.idempotencyKey);
      await tx.workspaceEvent.create({
        data: {
          tenantId: s.tenantId,
          itemId: id,
          actorId: session.userId,
          action: "SKILLED_SERVICE_STATUS",
          toStatus: "PENDING",
        },
      });
      const requester=await tx.user.findUniqueOrThrow({where:{id:session.userId},select:{fullName:true}});
      await notice(tx, s, unresolved?.contactOnly?"service:request:updated":"service:request:created", [s.workerId],true,`${requester.fullName} has requested your ${s.category} service in ${s.locality}, ${s.city}. Contact source: ${input.contactSource.replaceAll("_"," ").toLowerCase()}.`);
      return { id, duplicate: false };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const same = await db.skilledWorkerService.findUnique({
        where: {
          tenantId_requesterId_idempotencyKey: {
            tenantId: session.tenantId,
            requesterId: session.userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (same?.contentHash === contentHash)
        return { id: same.id, duplicate: true };
      throw new ApiError(
        409,
        "DUPLICATE_SERVICE",
        "An unresolved request for this worker and service already exists.",
      );
    }
    throw error;
  }
}

export async function serviceSnapshot(
  session: Session,
  id: string,
  admin = false,
): Promise<SkilledService> {
  const s = await db.skilledWorkerService.findFirst({
    where: {
      id,
      tenantId: session.tenantId,
      ...(admin && session.role === "ADMIN"
        ? {}
        : {
            OR: [{ requesterId: session.userId }, { workerId: session.userId }],
          }),
    },
    include: {
      worker: { select: { id: true, fullName: true, profileLogoUrl: true,phone:true,aboutMe:true } },
      requester: { select: { id: true, fullName: true,profileLogoUrl:true } },
      workerProfile: { select: { travel: true,rate:true,currency:true,rateType:true,yearsExperience:true,profile:{select:{verification:true}} } },
      tracking: true,
      enquiry: { select: { description: true } },
      reviews: { select: { id: true } },
    },
  });
  if (!s) throw missing();
  const customer = s.requesterId === session.userId && session.role !== "ADMIN",
    worker =
      s.workerId === session.userId && session.role === "BLUE_COLLAR_WORKER",
    active = activeStatuses.includes(s.status),
    pending = s.status === "PENDING";
  const prior = await db.advertiserReview.count({
    where: {
      tenantId: s.tenantId,
      advertiserId: s.workerId,
      reviewerId: s.requesterId,
    },
  });
  const busyWithAnother=worker&&pending&&Boolean(await db.skilledWorkerService.count({where:{tenantId:s.tenantId,workerId:s.workerId,id:{not:s.id},status:{in:activeStatuses}}}));
  const history = await db.workspaceEvent.findMany({
    where: { itemId: id, action: "SKILLED_SERVICE_STATUS" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { toStatus: true, createdAt: true, metadata: true },
  });
  const interactions=await db.workspaceEvent.findMany({where:{tenantId:s.tenantId,itemId:id,action:"SKILLED_SERVICE_CONTACT"},orderBy:{createdAt:"asc"},select:{metadata:true,createdAt:true}});
  const rating=await db.advertiserReview.aggregate({where:{tenantId:s.tenantId,advertiserId:s.workerId,hiddenAt:null},_avg:{stars:true},_count:true});
  return {
    id: s.id,
    reference: s.reference,
    status: s.status as SkilledServiceStatus,
    mode: s.mode as "INSTANT" | "NORMAL",
    version: s.version,
    workType: s.workType,
    category: s.category,
    description: s.enquiry.description ?? "",
    contactOnly:s.contactOnly,
    contact:s.contactOnly?{name:s.contactName,phone:s.contactPhone}:undefined,
    contactSource:s.contactSource as WorkerContactSource,
    destinationSource:s.destinationSource as "GPS"|"MANUAL",
    interactions:interactions.map(event=>({source:(event.metadata as {source:WorkerContactSource}).source,at:event.createdAt.toISOString()})),
    createdAt: s.createdAt.toISOString(),
    acceptedAt: s.acceptedAt?.toISOString() ?? null,
    enRouteAt: s.enRouteAt?.toISOString() ?? null,
    arrivedAt: s.arrivedAt?.toISOString() ?? null,
    completedAt: s.completedAt?.toISOString() ?? null,
    rejectedAt: s.rejectedAt?.toISOString() ?? null,
    worker: {
      id: s.worker.id,
      name: s.worker.fullName,
      photo: s.worker.profileLogoUrl,
      hasPhone:Boolean(s.worker.phone),about:s.worker.aboutMe,rate:s.workerProfile.rate,currency:s.workerProfile.currency,rateType:s.workerProfile.rateType,yearsExperience:s.workerProfile.yearsExperience,verified:s.workerProfile.profile.verification==="VERIFIED",rating:rating._avg.stars,reviewCount:rating._count,
    },
    requester: { id: s.requester.id, name: s.requester.fullName,photo:s.requester.profileLogoUrl },
    city: s.city,
    locality: s.locality,
    travelAvailable: s.workerProfile.travel === true,
    ...(s.mode==="INSTANT" ? {arrival:{radiusMeters:env.SKILLED_WORKER_ARRIVAL_RADIUS_METERS,detectedAt:serviceArrival(s.acceptanceLocation)?.detectedAt??null}} : {}),
    ...((customer || (worker && !pending && s.status !== "REJECTED")) &&
    ["PENDING", ...activeStatuses].includes(s.status)
      ? {
          destination: {
            address: s.destinationAddress,
            latitude: s.latitude,
            longitude: s.longitude,
            landmark: s.landmark,
            instructions: s.instructions,
            contactName: s.contactName,
            contactPhone: s.contactPhone,
          },
        }
      : {}),
    cancellation: s.cancelledAt
      ? {
          at: s.cancelledAt.toISOString(),
          by: s.cancelledById === s.requesterId ? "Customer" : "Worker",
          reason: s.cancellationReason ?? "Not specified",
        }
      : null,
    rejectionReason: s.rejectionReason,
    tracking: s.tracking
      ? {
          source: selectedServiceOrigin(s.acceptanceLocation, s.tracking.version)?.source ?? "GPS",
          status: s.tracking.status,
          ...(trackingStart(s.acceptanceLocation) ? {startedAt:trackingStart(s.acceptanceLocation)!.at,canReconnect:worker&&trackingStart(s.acceptanceLocation)!.autoResume&&trackingStart(s.acceptanceLocation)!.authSessionId===session.sessionId} : {}),
          ...(worker && active
            ? {
                id: s.tracking.id,
                version: s.tracking.version,
                ownedBySession: s.tracking.authSessionId === session.sessionId,
              }
            : {}),
        }
      : null,
    permissions: {
      accept: worker && pending && !s.contactOnly && !busyWithAnother,
      reject: worker && pending,
      cancel: (customer || worker) && (pending || active),
      progress: worker && active,
      otp: customer && active && completionCodeReady(s),
      complete: worker && s.status === "ARRIVED",
      track: customer && active && s.mode === "INSTANT",
      share:
        worker &&
        active &&
        s.mode === "INSTANT",
      changeMode: customer && pending && !s.contactOnly,
    },
    review: {
      eligible:
        customer && s.status === "COMPLETED" && Boolean(s.otpUsedAt) && !prior,
      submitted: prior > 0,
    },
    history: history.map((h) => ({
      status: h.toStatus!,
      at: h.createdAt.toISOString(),
      ...((h.metadata as { reason?: string }).reason
        ? { reason: (h.metadata as { reason: string }).reason }
        : {}),
    })),
  };
}

export const acceptanceSchema = z
  .object({
    consent: z.boolean(),
    workerAddressId: z.string().min(1).max(100).optional(),
    workerAddressUpdatedAt: z.string().datetime().optional(),
    startingLocation:z.object({latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),address:z.string().trim().min(5).max(1000),confirmed:z.literal(true)}).strict().optional(),
    publisherKey: z.string().uuid().optional(),
    initialFix: trackingFixSchema.optional(),
    transportMode: z.literal("DRIVE").optional(),
    rememberLocation:z.boolean().optional(),
  })
  .strict()
  .superRefine((value,context)=>{
    if(value.startingLocation&&(value.workerAddressId||value.initialFix||value.rememberLocation))context.addIssue({code:"custom",path:["startingLocation"],message:"Confirm one starting pin without attaching another location source."});
    if(value.workerAddressId && !value.workerAddressUpdatedAt)context.addIssue({code:"custom",path:["workerAddressUpdatedAt"],message:"Select your saved address again to confirm its current pin."});
    if(value.workerAddressId && (value.initialFix || value.rememberLocation))context.addIssue({code:"custom",path:["workerAddressId"],message:"Choose a saved starting address without attaching a fresh GPS observation."});
  });
export async function acceptService(
  session: Session,
  id: string,
  input: z.infer<typeof acceptanceSchema>,
) {
  if (session.role !== "BLUE_COLLAR_WORKER") throw missing();
  otpSecret();
  try {
    await db.$transaction(
      async (tx) => {
        const s = await locked(tx, id, session);
        if (s.workerId !== session.userId) throw missing();
        if (activeStatuses.includes(s.status)) return;
        if (s.status !== "PENDING") throw conflict();
        if(s.contactOnly)throw new ApiError(422,"SERVICE_DETAILS_REQUIRED","The customer must confirm a service address and work details before this contact enquiry can be accepted.");
        await requireVerifiedContact(tx, s.tenantId, s.requesterId, "hire");
        if(await tx.skilledWorkerService.count({where:{tenantId:s.tenantId,workerId:s.workerId,id:{not:s.id},status:{in:activeStatuses}}}))throw new ApiError(409,"WORKER_ALREADY_ACTIVE","Verify your active service's completion OTP before accepting another request.");
        const profile = await tx.workerProfile.findUnique({
          where: { profileId: s.workerProfileId },
          include: { profile: true },
        });
        const listing=profile&&await tx.workspaceItem.findFirst({where:{tenantId:session.tenantId,ownerId:session.userId,collection:'WORKER_PROFILES',status:{in:['AVAILABLE','BUSY']},publicAt:{not:null}},select:{id:true}});
        if (!profile || profile.profile.verification==='SUSPENDED'||!listing||!(profile.profile.verification==='VERIFIED'||profile.listingContentHash))
          throw new ApiError(
            409,
            "WORKER_UNAVAILABLE",
            "Your worker profile must be listed and active before accepting.",
          );
        let selectedOrigin: Prisma.InputJsonObject | undefined;
        if(input.startingLocation){
          const pin=input.startingLocation;
          selectedOrigin={source:"PIN",latitude:pin.latitude,longitude:pin.longitude,address:pin.address,selectedAt:new Date().toISOString()};
        }
        if(input.workerAddressId){
          const address=await tx.userAddress.findFirst({where:{id:input.workerAddressId,userId:session.userId,tenantId:session.tenantId}});
          if(!address)throw new ApiError(404,"ADDRESS_NOT_FOUND","Choose one of your own saved addresses.");
          const missingFields=missingServiceAddressFields(address);
          if(missingFields.length)throw new ApiError(422,"ADDRESS_INCOMPLETE","Complete the selected address and confirm its map pin before accepting.");
          if(input.workerAddressUpdatedAt!==address.updatedAt.toISOString())throw new ApiError(409,"ADDRESS_CHANGED","Your selected address has changed. Select it again to confirm its current pin.");
          selectedOrigin={source:"ADDRESS",addressId:address.id,addressUpdatedAt:address.updatedAt.toISOString(),address:addressText(address),latitude:address.latitude,longitude:address.longitude,selectedAt:new Date().toISOString()};
        }
        if (s.mode === "INSTANT") {
          if (!env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)
            throw new ApiError(
              503,
              "INSTANT_UNAVAILABLE",
              "Instant service is currently unavailable.",
            );
          if (!profile.travel)
            throw new ApiError(
              409,
              "TRAVEL_UNAVAILABLE",
              "Travel availability is off. The customer must explicitly agree to a normal request first.",
            );
          if (
            !input.consent ||
            (!selectedOrigin && (!input.initialFix || !input.publisherKey || !input.transportMode)) ||
            !s.addressConsentAt ||
            s.latitude === null ||
            s.longitude === null
          )
            throw new ApiError(
              422,
              "TRACKING_CONSENT_REQUIRED",
              "Confirm your starting location on the map. The request remains pending.",
            );
          if(input.initialFix)validateFix(input.initialFix);
          const redis = await serviceRedis();
          const tracking = await tx.skilledServiceTracking.create({
            data: {
              serviceId: s.id,
              authSessionId: session.sessionId,
              // A saved starting pin grants no browser a GPS publishing key.
              // Explicitly resuming live sharing rotates this fence/key later.
              publisherHash: digest(selectedOrigin ? randomUUID() : input.publisherKey!),
              status: "ACTIVE",
              consentAt: new Date(),
            },
          });
          if(input.initialFix)await redis.set(
            pointKey(s.id),
            JSON.stringify({
              ...input.initialFix,
              receivedAt: Date.now(),
              trackingId: tracking.id,
              trackingVersion: tracking.version,
            }),
            { EX: env.SKILLED_WORKER_LOCATION_TTL_SECONDS },
          );
        }
        let next = await transition(tx, s, "ACCEPTED", session.userId, {
          acceptedAt: new Date(),
          transportMode: selectedOrigin ? "DRIVE" : input.transportMode,
          ...(s.mode==="NORMAL" ? issueOtp(s) : {}),
          ...(selectedOrigin ? {acceptanceLocation:selectedOrigin} : input.initialFix?{acceptanceLocation:{...input.initialFix,receivedAt:Date.now(),consentAt:Date.now(),source:"GPS"}}:{}),
        });
        if(input.initialFix&&!selectedOrigin)next=await releaseArrivalOtp(tx,next,input.initialFix);
        if(input.rememberLocation&&input.initialFix)await rememberLocation(tx,session.userId,input.initialFix);
        const worker=await tx.user.findUniqueOrThrow({where:{id:session.userId},select:{fullName:true}});
        await notice(tx, next, "service:request:accepted", [s.requesterId],true,`${worker.fullName} has accepted your service request and is ready for service.`);
      },
      { timeout: 20000 },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new ApiError(
        409,
        "WORKER_ALREADY_ACTIVE",
        "Verify your active service's completion OTP before accepting another request.",
      );
    throw error;
  }
}
export async function progressService(
  session: Session,
  id: string,
  status: "EN_ROUTE" | "ARRIVED",
) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (session.role !== "BLUE_COLLAR_WORKER" || s.workerId !== session.userId)
      throw missing();
    if (s.status === status) return;
    if(status==="ARRIVED"&&s.mode==="INSTANT"&&!completionCodeReady(s))throw new ApiError(409,"ARRIVAL_NOT_CONFIRMED","Your fresh GPS location must reach the customer's arrival area before marking arrival. Location sharing can continue while you travel.");
    if (
      !(
        status === "EN_ROUTE" ? ["ACCEPTED"] : ["ACCEPTED", "EN_ROUTE"]
      ).includes(s.status)
    )
      throw conflict();
    const next = await transition(
      tx,
      s,
      status,
      session.userId,
      status === "EN_ROUTE"
        ? { enRouteAt: new Date() }
        : { arrivedAt: new Date() },
    );
    await notice(tx, next, "service:status:updated", [s.requesterId], false);
    if (status === "ARRIVED"&&!trackingStart(s.acceptanceLocation)?.autoResume) await stopTracking(tx, s.id);
  });
}
export async function cancelService(
  session: Session,
  id: string,
  reason: string,
) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (s.status === "CANCELLED") return;
    if (!unresolvedStatuses.includes(s.status)) throw conflict();
    await stopTracking(tx, id);
    const next = await transition(
      tx,
      s,
      "CANCELLED",
      session.userId,
      {
        cancelledAt: new Date(),
        cancelledById: session.userId,
        cancellationReason: reason,
        otpNonce: null,
        otpDigest: null,
        otpExpiresAt: null,
      },
      reason,
    );
    await notice(
      tx,
      next,
      "service:request:cancelled",
      [s.requesterId, s.workerId].filter((user) => user !== session.userId),
    );
  });
}
export async function rejectService(
  session: Session,
  id: string,
  reason: string,
) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (session.role !== "BLUE_COLLAR_WORKER" || s.workerId !== session.userId)
      throw missing();
    if (s.status === "REJECTED") return;
    if (s.status !== "PENDING") throw conflict();
    const next = await transition(
      tx,
      s,
      "REJECTED",
      session.userId,
      { rejectedAt: new Date(), rejectionReason: reason },
      reason,
    );
    await notice(tx, next, "service:request:rejected", [s.requesterId]);
  });
}
export async function completionOtp(
  session: Session,
  id: string,
  regenerate = false,
) {
  return db.$transaction(async (tx) => {
    let s = await locked(tx, id, session);
    if (s.requesterId !== session.userId) throw missing();
    if (!activeStatuses.includes(s.status) || s.otpUsedAt) throw conflict();
    if(!completionCodeReady(s))throw new ApiError(409,"OTP_WAITING_FOR_ARRIVAL","The completion OTP will appear when the worker reaches your arrival area.");
    if (regenerate) {
      const now = Date.now(),
        expired = !s.otpExpiresAt || s.otpExpiresAt.valueOf() <= now,
        exhausted = s.otpAttempts >= env.SKILLED_WORKER_OTP_MAX_ATTEMPTS;
      if (
        (!expired && !exhausted) ||
        (s.otpLockedUntil && s.otpLockedUntil.valueOf() > now) ||
        (s.otpIssuedAt && now - s.otpIssuedAt.valueOf() < 60000)
      )
        throw new ApiError(
          429,
          "OTP_COOLDOWN",
          "Wait for the completion code cooldown before regenerating.",
        );
      s = await tx.skilledWorkerService.update({
        where: { id },
        data: issueOtp(s),
      });
      await notice(tx,s,"service:completion-code:ready",[s.requesterId],true,"Your service completion OTP has been regenerated. Share it only after the work is complete.");
    }
    if (!s.otpNonce || !s.otpExpiresAt) throw conflict();
    if (
      s.otpExpiresAt.valueOf() <= Date.now() ||
      s.otpAttempts >= env.SKILLED_WORKER_OTP_MAX_ATTEMPTS
    )
      return {
        available: false,
        expiresAt: s.otpExpiresAt.toISOString(),
        lockedUntil: s.otpLockedUntil?.toISOString() ?? null,
      };
    return {
      available: true,
      code: otpCode(s, s.otpNonce),
      expiresAt: s.otpExpiresAt.toISOString(),
    };
  });
}
export async function completeService(
  session: Session,
  id: string,
  code: string,
) {
  const result = await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (session.role !== "BLUE_COLLAR_WORKER" || s.workerId !== session.userId)
      throw missing();
    if (s.status === "COMPLETED") return { completed: true };
    if (s.status !== "ARRIVED" || s.otpUsedAt) throw conflict();
    if(!completionCodeReady(s))return {error:"The completion code becomes available to the customer after arrival."};
    if (
      !s.otpExpiresAt ||
      s.otpExpiresAt.valueOf() <= Date.now() ||
      s.otpAttempts >= env.SKILLED_WORKER_OTP_MAX_ATTEMPTS
    )
      return {
        error:
          "Completion code is unavailable. Ask the customer to check or regenerate it.",
      };
    if (!matchesOtp(s, code)) {
      const attempts = s.otpAttempts + 1;
      await tx.skilledWorkerService.update({
        where: { id },
        data: {
          otpAttempts: attempts,
          ...(attempts >= env.SKILLED_WORKER_OTP_MAX_ATTEMPTS
            ? { otpLockedUntil: new Date(Date.now() + 15 * 60000) }
            : {}),
        },
      });
      return {
        error:
          "Unable to verify the completion code. Check it with the customer.",
      };
    }
    await stopTracking(tx, id);
    const next = await transition(tx, s, "COMPLETED", session.userId, {
      completedAt: new Date(),
      otpUsedAt: new Date(),
      otpNonce: null,
      otpDigest: null,
    });
    await notice(tx, next, "service:request:completed", [
      s.workerId,
      s.requesterId,
    ]);
    await notice(tx, next, "service:review:available", [s.requesterId], false);
    return { completed: true };
  });
  if (result.error) throw new ApiError(422, "OTP_INVALID", result.error);
  return result;
}

export async function changeServiceMode(
  session: Session,
  id: string,
  input: {
    mode: "NORMAL" | "INSTANT";
    consent: boolean;
    latitude?: number;
    longitude?: number;
    deviceLocation?:z.infer<typeof fixSchema>;
  },
) {
  await db.$transaction(async (tx) => {
    const s = await locked(tx, id, session);
    if (
      s.requesterId !== session.userId ||
      s.status !== "PENDING" ||
      s.contactOnly ||
      !input.consent
    )
      throw conflict();
    if (input.mode === "INSTANT") {
      if(!input.deviceLocation)throw new ApiError(422,"GPS_REQUIRED","Obtain a fresh GPS observation before switching to instant service.");
      validateInitialLocation(input.deviceLocation);
      const worker = await tx.workerProfile.findUnique({
        where: { profileId: s.workerProfileId },
      });
      if (!worker?.travel || !env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED)
        throw new ApiError(
          409,
          "TRAVEL_UNAVAILABLE",
          "Instant service is unavailable.",
        );
      if (input.latitude === undefined || input.longitude === undefined)
        throw new ApiError(
          422,
          "DESTINATION_REQUIRED",
          "Confirm the destination coordinates and address-sharing consent first.",
        );
      await serviceRedis();
    }
    const next = await tx.skilledWorkerService.update({
      where: { id },
      data: {
        mode: input.mode,
        version: { increment: 1 },
        ...(input.mode === "INSTANT"
          ? {
              latitude: input.latitude,
              longitude: input.longitude,
              addressConsentAt: new Date(),
              customerLocation:{...input.deviceLocation!,receivedAt:Date.now(),consentAt:Date.now(),source:"GPS"},destinationSource:"MANUAL",
            }
          : {}),
      },
    });
    await notice(
      tx,
      next,
      "service:status:updated",
      [s.workerId, s.requesterId],
      false,
      "Customer agreed to " + input.mode.toLowerCase() + " service.",
    );
  });
}

/** Called inside the existing profile-save transaction; changing travel never silently changes request mode. */
export async function workerTravelChanged(
  tx: Tx,
  profileId: string,
  travel: boolean,
  actorId: string,
) {
  const services = await tx.skilledWorkerService.findMany({
    where: {
      workerProfileId: profileId,
      mode: "INSTANT",
      status: { in: unresolvedStatuses },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  for (const { id } of services) {
    await tx.$queryRaw`SELECT id FROM "SkilledWorkerService" WHERE id=${id} FOR UPDATE`;
    const s = await tx.skilledWorkerService.findUniqueOrThrow({
      where: { id },
    });
    if (!unresolvedStatuses.includes(s.status)) continue;
    if (!travel && activeStatuses.includes(s.status))
      await stopTracking(tx, id);
    const next = await tx.skilledWorkerService.update({
      where: { id },
      data: { version: { increment: 1 } },
    });
    await notice(
      tx,
      next,
      !travel && activeStatuses.includes(s.status)
        ? "service:tracking:paused"
        : "service:status:updated",
      [s.workerId, s.requesterId],
      false,
      travel
        ? "Worker travel availability is on. Tracking requires explicit worker consent to resume."
        : "Worker travel availability is off. Live tracking is paused; pending instant requests require explicit agreement to change mode.",
    );
  }
}
