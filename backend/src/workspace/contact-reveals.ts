import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {Router,type Router as ExpressRouter} from "express";
import {z} from "zod";
import {normalizeContactPhone,siteLocales} from "@the-property-pillar/contracts";
import {sendSuccess} from "../helpers/api-response.js";
import {parseInput} from "../helpers/parse-input.js";
import {requireSession} from "../middleware/session.middleware.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {workspacePrisma as db} from "./db.js";
import type {WorkspaceSession} from "./types.js";
import {workerContact} from "../skilled-services/worker-contact.js";
import {randomUUID} from "node:crypto";

export async function propertyContactDetails(tenantId:string,listingId:string){
  const item=await db.workspaceItem.findFirst({where:{id:listingId,tenantId,collection:"PROPERTIES",status:"PUBLISHED",publicAt:{not:null},owner:{status:"ACTIVE"}},select:{id:true,title:true,publicAt:true,data:true,owner:{select:{id:true,fullName:true,role:true,profileLogoUrl:true,email:true,emailVerifiedAt:true,domainProfiles:{where:{verification:{not:"SUSPENDED"}},select:{role:true,verification:true,dealerProfile:{select:{agencyName:true}},builderProfile:{select:{brandName:true,legalName:true,contactEmail:true}}}}}}}});
  if(!item?.owner)throw new ApiError(404,"CONTACT_UNAVAILABLE","Listing unavailable.");
  const owner=item.owner,data=item.data as Record<string,unknown>,profile=owner.domainProfiles.find(p=>p.role===owner.role);
  const source=data.sourceListing as {publisherOffice?:{email?:string}}|undefined;
  const candidate=profile?.builderProfile?.contactEmail||source?.publisherOffice?.email||(owner.emailVerifiedAt?owner.email:undefined);
  const email=z.string().email().safeParse(candidate);
  return {advertiser:{id:owner.id,name:owner.fullName,role:owner.role,logoUrl:owner.profileLogoUrl,agencyName:profile?.dealerProfile?.agencyName||profile?.builderProfile?.brandName||profile?.builderProfile?.legalName||undefined,verified:profile?.verification==="VERIFIED",...(email.success?{email:email.data}:{})},
    listing:{id:item.id,title:item.title,postedAt:item.publicAt,...Object.fromEntries(["city","locality","price","currency","areaValue","areaUnit","bedrooms","listingIntent"].flatMap(key=>typeof data[key]==="string"||typeof data[key]==="number"?[[key,data[key]]]:[]))}};
}

export async function recordMobileReveal(session:WorkspaceSession,recipientId:string,listingId:string|null,title:string,locale="en",requirement?:string){
  if(session.userId===recipientId)return;
  const key=createHash("sha256").update(JSON.stringify(["mobile-reveal",session.tenantId,session.userId,recipientId,listingId])).digest("hex");
  return db.$transaction(async tx=>{
    const [viewer,target]=await Promise.all([
      tx.user.findFirst({where:{id:session.userId,tenantId:session.tenantId,status:"ACTIVE"},select:{id:true,fullName:true,phone:true,email:true,emailVerifiedAt:true,role:true}}),
      tx.user.findFirst({where:{id:recipientId,tenantId:session.tenantId,status:"ACTIVE"},select:{id:true,role:true}}),
    ]);
    const callback=normalizeContactPhone(viewer?.phone??"");
    if(!viewer||!target)throw new ApiError(404,"CONTACT_UNAVAILABLE","This contact is unavailable.");
    if(!callback)throw new ApiError(403,"CALLBACK_PHONE_REQUIRED","Add and verify your mobile number in your account before viewing this contact.");
    const parent=listingId?await tx.workspaceItem.findFirst({where:{id:listingId,tenantId:session.tenantId,ownerId:target.id},select:{collection:true}}):null;
    if(listingId&&!parent)throw new ApiError(404,"CONTACT_UNAVAILABLE","This contact is unavailable.");
    if(parent?.collection==="WORKER_PROFILES")throw new ApiError(422,"SERVICE_CONFIRMATION_REQUIRED","Use the confirmed skilled-worker contact workflow to view this number.");
    const relation=parent?({PROPERTIES:"propertyId",BUILDER_PROJECTS:"projectId",DEALER_PROFILES:"dealerProfileId",SERVICE_PROFILES:"serviceProfileId",MATERIAL_PRODUCTS:"materialProductId",WORKER_PROFILES:"workerProfileId",JOB_APPLICATIONS:"applicationId"} as Record<string,string>)[parent.collection]:undefined;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))::text`;
    const existing=await tx.workspaceItem.findUnique({where:{tenantId_enquiryRequestKey:{tenantId:session.tenantId,enquiryRequestKey:key}},select:{id:true,data:true}});
    if(existing)return existing;
    const property=["DEALER","BUILDER","OWNER"].includes(target.role);
    const message=`${viewer.fullName} viewed your mobile number.`+(requirement?.trim()?"\n\n"+requirement.trim():"");
    return tx.workspaceItem.create({data:{tenantId:session.tenantId,enquiryRequestKey:key,ownerId:viewer.id,targetUserId:target.id,parentId:listingId,
      collection:property?"PROPERTY_INQUIRIES":"SERVICE_INQUIRIES",status:"PENDING",title,
      data:{...(relation&&listingId?{[relation]:listingId}:{}),inquiryType:"CALLBACK",fullName:viewer.fullName,phone:callback,...(viewer.emailVerifiedAt&&viewer.email?{email:viewer.email}:{}),message,source:"CONTACT_REVEAL",visitorType:viewer.role,consentAccepted:true,consentAcceptedAt:new Date().toISOString()},
      events:{create:{tenantId:session.tenantId,actorId:viewer.id,action:"CONTACT_VIEWED",toStatus:"PENDING",metadata:{message,contactPhone:callback}}},
      enquiryEmail:{create:{locale:siteLocales.includes(locale as typeof siteLocales[number])?locale:"en",nextAttempt:new Date()}}},select:{id:true,data:true}});
  },{timeout:15000});
}

export const contactReveals:ExpressRouter=Router();
contactReveals.post("/public/contact-reveals/inquiries/:id/feedback",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!,id=String(req.params.id);
  const feedback=parseInput(z.object({callOutcome:z.enum(["YES","NO","NO_ANSWER"]).optional(),purpose:z.enum(["INVESTMENT","SELF_USE"]).optional()}).strict().refine(value=>Boolean(value.callOutcome||value.purpose),"Choose a response."),req.body);
  await db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "WorkspaceItem" WHERE id=${id} AND "tenantId"=${session.tenantId} FOR UPDATE`;
    const item=await tx.workspaceItem.findFirst({where:{id,tenantId:session.tenantId,ownerId:session.userId,collection:"PROPERTY_INQUIRIES",data:{path:["source"],equals:"CONTACT_REVEAL"}},select:{data:true}});
    if(!item)throw new ApiError(404,"INQUIRY_NOT_FOUND","Contact inquiry not found.");
    const data=item.data as Prisma.JsonObject,previous=data.contactFeedback;
    await tx.workspaceItem.update({where:{id},data:{data:{...data,contactFeedback:{...(previous&&typeof previous==="object"&&!Array.isArray(previous)?previous:{}),...feedback,updatedAt:new Date().toISOString()}}}});
  });sendSuccess(res,{saved:true});
}));
const directories={properties:{collection:"PROPERTIES",statuses:["PUBLISHED"]},projects:{collection:"BUILDER_PROJECTS",statuses:["PUBLISHED"]},dealers:{collection:"DEALER_PROFILES",statuses:["VERIFIED"]},professionals:{collection:"SERVICE_PROFILES",statuses:["PUBLISHED"]},materials:{collection:"MATERIAL_PRODUCTS",statuses:["PUBLISHED","OUT_OF_STOCK"]},workers:{collection:"WORKER_PROFILES",statuses:["AVAILABLE","BUSY"]},jobs:{collection:"JOBS",statuses:["PUBLISHED"]}} as const;
contactReveals.post("/public/contact-reveals/:kind/:id",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!,kind=String(req.params.kind),config=directories[kind as keyof typeof directories];
  if(!config)throw new ApiError(404,"CONTACT_UNAVAILABLE","Contact not found.");
  const listing=await db.workspaceItem.findFirst({where:{id:String(req.params.id),tenantId:session.tenantId,collection:config.collection,status:{in:[...config.statuses]},publicAt:{not:null},owner:{status:"ACTIVE"},...(kind==="projects"?{builderProject:{is:publicProjectWhere(session.tenantId)}}:{})},select:{id:true,title:true,ownerId:true,data:true}});
  if(!listing?.ownerId)throw new ApiError(404,"CONTACT_UNAVAILABLE","Contact not found.");
  if(kind==="workers"){
    const result=await workerContact(session,listing.ownerId,"SHOW_NUMBER",z.string().uuid().parse(req.body?.idempotencyKey??randomUUID()));
    res.set("Cache-Control","private, no-store");sendSuccess(res,{phone:result.phone,service:result.service});return;
  }
  const data=listing.data as {publicContactConsent?:boolean;phone?:string;contactPhone?:string};
  const profile=data.publicContactConsent!==false?await db.domainProfile.findFirst({where:{userId:listing.ownerId,...(kind==="professionals"?{role:"PROFESSIONAL" as const,verification:{not:"SUSPENDED" as const}}:{verification:"VERIFIED" as const}),user:{tenantId:session.tenantId,status:"ACTIVE",role:{in:["DEALER","BUILDER","PROFESSIONAL","VENDOR","BLUE_COLLAR_WORKER"]}}},select:{user:{select:{phone:true}}}}):null;
  const phone=data.publicContactConsent===true?normalizeContactPhone(data.phone||data.contactPhone||profile?.user.phone||""):profile?normalizeContactPhone(profile.user.phone||""):undefined;
  if(!phone)throw new ApiError(404,"CONTACT_UNAVAILABLE","Send an inquiry to request contact details.");
  const enquiry=parseInput(z.object({message:z.string().trim().max(1000).optional(),consentAccepted:z.literal(true).optional()}).strict(),req.body??{});
  if(enquiry.message&&!enquiry.consentAccepted)throw new ApiError(422,"CONSENT_REQUIRED","Agree to share your enquiry and contact details.");
  await recordMobileReveal(session,listing.ownerId,listing.id,listing.title,String(req.query.locale||"en"),enquiry.message);
  res.set("Cache-Control","private, no-store");sendSuccess(res,{phone});
}));
contactReveals.post("/public/accounts/:id/contact",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!,id=String(req.params.id);
  const target=await db.user.findFirst({where:{id,tenantId:session.tenantId,status:"ACTIVE"},select:{id:true,fullName:true,phone:true,role:true,domainProfiles:{where:{verification:{not:"SUSPENDED"}},select:{jobSeekerProfile:{select:{searchable:true,contactVisibility:true}}}}}});
  if(!target)throw new ApiError(404,"CONTACT_UNAVAILABLE","Contact not found.");
  if(target.role==="BLUE_COLLAR_WORKER"){
    const result=await workerContact(session,target.id,"SHOW_NUMBER",z.string().uuid().parse(req.body?.idempotencyKey??randomUUID()));
    res.set("Cache-Control","private, no-store");sendSuccess(res,{phone:result.phone,service:result.service});return;
  }
  let listingId:string|null=null;
  if(target.role==="WHITE_COLLAR_SEEKER"){
    const profile=target.domainProfiles.find(p=>p.jobSeekerProfile)?.jobSeekerProfile;
    const application=await db.workspaceItem.findFirst({where:{tenantId:session.tenantId,ownerId:id,collection:"JOB_APPLICATIONS",status:{notIn:["WITHDRAWN","REJECTED"]},...(session.role==="ADMIN"?{}:{parent:{ownerId:session.userId,tenantId:session.tenantId}})},select:{id:true}});
    if(id!==session.userId&&(!application||!profile?.searchable||profile.contactVisibility!=="After application"))throw new ApiError(403,"CONTACT_PRIVATE","This candidate has not shared contact access.");
    listingId=application?.id??null;
  }else{
    const listing=await db.workspaceItem.findFirst({where:{tenantId:session.tenantId,ownerId:id,collection:{in:["PROPERTIES","BUILDER_PROJECTS","DEALER_PROFILES","SERVICE_PROFILES","MATERIAL_PRODUCTS","WORKER_PROFILES"]},status:{in:["PUBLISHED","VERIFIED","AVAILABLE","BUSY","OUT_OF_STOCK"]},publicAt:{not:null},data:{path:["publicContactConsent"],equals:true},OR:[{collection:{not:"BUILDER_PROJECTS"}},{builderProject:{is:publicProjectWhere(session.tenantId)}}]},select:{id:true}});
    if(!listing&&id!==session.userId)throw new ApiError(403,"CONTACT_PRIVATE","Contact access is not available.");listingId=listing?.id??null;
  }
  const phone=normalizeContactPhone(target.phone??"");if(!phone)throw new ApiError(404,"CONTACT_UNAVAILABLE","Contact number not available.");
  await recordMobileReveal(session,id,listingId,target.fullName,String(req.query.locale||"en"));sendSuccess(res,{phone});
}));
import {publicProjectWhere} from "../projects/public-visibility.js";
