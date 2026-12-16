import {Router,type Router as ExpressRouter} from "express";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {env} from "../config/env.js";
import {sendSuccess} from "../helpers/api-response.js";
import {parseInput} from "../helpers/parse-input.js";
import {requireSession} from "../middleware/session.middleware.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {workspacePrisma as db} from "./db.js";
import {advertiserRatings,publicReviewWhere,successfulInquiryStatuses,reviewableAdvertiserRoles,reviewRoleAllowed,peerReviewMessages} from "./advertiser-ratings.js";
export {reviewRoleAllowed} from "./advertiser-ratings.js";
import type {WorkspaceSession} from "./types.js";
import {qualifyingWorkerService,submitServiceReview} from "../skilled-services/reviews.js";

export const advertiserReviews:ExpressRouter=Router();
const input=z.object({inquiryId:z.string().min(1).max(100),stars:z.number().int().min(1).max(5),title:z.string().trim().min(3,"Write a title of at least 3 characters.").max(160).optional(),body:z.string().trim().min(10,"Write at least 10 characters.").max(2000)}).strict();
async function eligibility(tenantId:string,advertiserId:string,session?:WorkspaceSession){
  const advertiser=await db.user.findFirst({where:{id:advertiserId,tenantId,status:"ACTIVE",role:{in:reviewableAdvertiserRoles}},select:{id:true,role:true}});
  if(!advertiser)throw new ApiError(404,"ADVERTISER_UNAVAILABLE","Advertiser not found.");
  if(!session)return {allowed:false,reason:"Sign in to review a completed transaction."};
  const reviewer=await db.user.findFirst({where:{id:session.userId,tenantId,status:"ACTIVE"},select:{id:true,role:true}});
  if(!reviewer||!reviewRoleAllowed(reviewer,advertiser))return {allowed:false,reason:reviewer?.id===advertiser.id?"You cannot review your own profile.":reviewer?.role===advertiser.role?peerReviewMessages[advertiser.role]!:"This account cannot review this advertiser."};
  const inquiry=await db.workspaceItem.findFirst({where:{tenantId,ownerId:reviewer.id,targetUserId:advertiserId,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES"]},status:{in:successfulInquiryStatuses}},orderBy:{updatedAt:"desc"},select:{id:true}});
  if(advertiser.role==="BLUE_COLLAR_WORKER"){
    const service=await qualifyingWorkerService(tenantId,advertiserId,reviewer.id);
    const existing=await db.advertiserReview.count({where:{tenantId,advertiserId,reviewerId:reviewer.id}});
    return service&&!existing?{allowed:true,inquiryId:service.id,reason:""}:{allowed:false,reason:existing?"Review Submitted":"Complete a service with this worker using the completion OTP to write a review."};
  }
  return inquiry?{allowed:true,inquiryId:inquiry.id,reason:""}:{allowed:false,reason:"You can review after your enquiry is Accepted, Sold or Rented."};
}
advertiserReviews.get("/public/listing-profiles/:id/reviews",asyncHandler(async(req,res)=>{
  const tenantId=req.session?.tenantId??env.PUBLIC_TENANT_ID,id=String(req.params.id);
  const page=parseInput(z.coerce.number().int().positive().max(10000).default(1),req.query.page);
  const [access,summary,items,mine,buckets]=await Promise.all([
    eligibility(tenantId,id,req.session),advertiserRatings(tenantId,[id]),
    db.advertiserReview.findMany({where:publicReviewWhere(tenantId,id),orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(page-1)*10,take:10,select:{id:true,stars:true,title:true,body:true,createdAt:true,updatedAt:true,reviewer:{select:{fullName:true,profileLogoUrl:true}}}}),
    req.session?db.advertiserReview.findUnique({where:{tenantId_advertiserId_reviewerId:{tenantId,advertiserId:id,reviewerId:req.session.userId}},select:{id:true,stars:true,title:true,body:true}}):null,
    db.advertiserReview.groupBy({by:["stars"],where:publicReviewWhere(tenantId,id),_count:{_all:true}}),
  ]);
  const distribution=Object.fromEntries([5,4,3,2,1].map(stars=>[stars,buckets.find(row=>row.stars===stars)?._count._all??0]));
  res.set("Cache-Control","private, no-store");sendSuccess(res,{...(summary.get(id)??{rating:null,reviewCount:0}),distribution,items,page,pageSize:10,eligibility:access,mine});
}));
advertiserReviews.post("/public/listing-profiles/:id/reviews",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!,id=String(req.params.id),body=parseInput(input,req.body);
  const advertiser=await db.user.findFirst({where:{id,tenantId:session.tenantId},select:{role:true}});
  if(advertiser?.role==="BLUE_COLLAR_WORKER"){
    const service=await qualifyingWorkerService(session.tenantId,id,session.userId);
    if(!service)throw new ApiError(403,"REVIEW_NOT_ELIGIBLE","An OTP-completed service is required.");
    sendSuccess(res,await submitServiceReview(session,service.id,body.stars,body.body,body.title),201);return;
  }
  const access=await eligibility(session.tenantId,id,session);
  if(!access.allowed)throw new ApiError(403,"REVIEW_NOT_ELIGIBLE",access.reason);
  const review=await db.$transaction(async tx=>{
    const [inquiry]=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "WorkspaceItem" WHERE id=${body.inquiryId} AND "tenantId"=${session.tenantId} AND "ownerId"=${session.userId} AND "targetUserId"=${id} AND collection IN ('PROPERTY_INQUIRIES','SERVICE_INQUIRIES') AND status IN (${Prisma.join(successfulInquiryStatuses)}) FOR UPDATE`;
    if(!inquiry)throw new ApiError(403,"REVIEW_NOT_ELIGIBLE","An Accepted, Sold or Rented enquiry belonging to you is required.");
    const reviewer=await tx.user.findFirst({where:{id:session.userId,tenantId:session.tenantId,status:"ACTIVE"},select:{id:true,role:true}});
    const target=await tx.user.findFirst({where:{id,tenantId:session.tenantId,status:"ACTIVE"},select:{id:true,role:true}});
    if(!reviewer||!target||!reviewRoleAllowed(reviewer,target))throw new ApiError(403,"REVIEW_NOT_ELIGIBLE","This account cannot review this advertiser.");
    return tx.advertiserReview.upsert({where:{tenantId_advertiserId_reviewerId:{tenantId:session.tenantId,advertiserId:id,reviewerId:session.userId}},
      create:{tenantId:session.tenantId,advertiserId:id,reviewerId:session.userId,inquiryId:inquiry.id,stars:body.stars,title:body.title??"",body:body.body},update:{inquiryId:inquiry.id,stars:body.stars,...(body.title!==undefined?{title:body.title}:{}),body:body.body},select:{id:true,stars:true,title:true,body:true}});
  });sendSuccess(res,review,201);
}));

async function recipientInquiry(id:string,session:WorkspaceSession){
  const item=await db.workspaceItem.findFirst({where:{id,tenantId:session.tenantId,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES","MATERIAL_RFQS","LOAN_INQUIRIES"]},...(session.role==="ADMIN"?{}:{targetUserId:session.userId})},select:{id:true}});
  if(!item)throw new ApiError(403,"INTERNAL_NOTES_FORBIDDEN","Only the inquiry recipient or an administrator can access internal notes.");
  return item;
}
advertiserReviews.get("/workspace/inquiries/:id/activity",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!;
  const item=await db.workspaceItem.findFirst({where:{id:String(req.params.id),tenantId:session.tenantId,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES","MATERIAL_RFQS","LOAN_INQUIRIES"]},...(session.role==="ADMIN"?{}:{OR:[{ownerId:session.userId},{targetUserId:session.userId}]})},select:{id:true,ownerId:true,targetUserId:true,targetUser:{select:{role:true}},status:true}});
  if(!item)throw new ApiError(404,"INQUIRY_NOT_FOUND","Inquiry not found.");
  const canAddNotes=item.targetUserId===session.userId||session.role==="ADMIN";
  let canReview=item.ownerId===session.userId&&item.targetUserId&&item.targetUser&&reviewRoleAllowed({id:session.userId,role:session.role},{id:item.targetUserId,role:item.targetUser.role})&&successfulInquiryStatuses.includes(item.status);
  if(item.ownerId===session.userId&&item.targetUser?.role==="BLUE_COLLAR_WORKER"&&item.targetUserId){const qualified=await qualifyingWorkerService(session.tenantId,item.targetUserId,session.userId),submitted=await db.advertiserReview.count({where:{tenantId:session.tenantId,advertiserId:item.targetUserId,reviewerId:session.userId}});canReview=Boolean(qualified&&!submitted);}
  sendSuccess(res,{canAddNotes,reviewProfileId:canReview?item.targetUserId:null});
}));
advertiserReviews.get("/workspace/inquiries/:id/notes",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!;const item=await recipientInquiry(String(req.params.id),session);
  const notes=await db.workspaceEvent.findMany({where:{tenantId:session.tenantId,itemId:item.id,action:"INTERNAL_NOTE"},orderBy:{createdAt:"desc"},take:100,select:{id:true,metadata:true,createdAt:true,actor:{select:{fullName:true}}}});
  sendSuccess(res,notes.map(note=>({id:note.id,text:(note.metadata as {text?:string}).text,createdAt:note.createdAt,author:note.actor?.fullName??"Account"})));
}));
advertiserReviews.post("/workspace/inquiries/:id/notes",requireSession,asyncHandler(async(req,res)=>{
  const session=req.session!,item=await recipientInquiry(String(req.params.id),session);
  const {text}=parseInput(z.object({text:z.string().trim().min(1).max(4000)}).strict(),req.body);
  await db.workspaceEvent.create({data:{tenantId:session.tenantId,itemId:item.id,actorId:session.userId,action:"INTERNAL_NOTE",metadata:{text}}});sendSuccess(res,{saved:true},201);
}));
