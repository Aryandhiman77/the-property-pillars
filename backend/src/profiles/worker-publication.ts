import {prisma} from '../database/prisma.js';
import type {AuthSessionContext} from '../types/auth.js';
import {ApiError} from '../utils/api-error.js';
import {profileReviewSource,reviewWholeProfile} from './automated-review.js';
import {bump,conflict,ensureProfile,snapshot} from './profile.js';
import {syncWorkerListing,workerListingContent,workerListingInclude} from './worker-listing.js';
import {nearestDeliveryCity} from '../locations/delivery-cities.js';

function assertListable(profile:{verification:string;completion:{percentage:number}},status?:string){
 if(profile.verification==='SUSPENDED'||status&&['SUSPENDED','ARCHIVED','REJECTED'].includes(status))
  throw new ApiError(409,'WORKER_LISTING_UNAVAILABLE','This profile is archived or restricted. Restore or resolve it before listing.');
 if(profile.completion.percentage!==100)throw new ApiError(422,'PROFILE_INCOMPLETE','Complete and save all required profile fields before listing.');
}

/** Single publication boundary; a future plan/entitlement gate belongs here.
 * Listing is free now. Content approval never grants identity verification. */
export async function listWorkerProfile(session:AuthSessionContext,revision:number){
 if(session.role!=='BLUE_COLLAR_WORKER')throw new ApiError(403,'WRONG_ROLE','Only workers can list their worker profile here.');
 const profile=await ensureProfile(session);
 const current=await snapshot(prisma,profile.id,session.tenantId);
 if(current.revision!==revision)throw conflict();
 assertListable(current,current.listing?.status);
 const source=await prisma.domainProfile.findUniqueOrThrow({where:{id:profile.id},include:workerListingInclude});
 if(!source.user.phone)throw new ApiError(422,'VERIFY_MOBILE_BEFORE_LISTING','Verify and save your mobile number before listing your profile.');
 const review=workerListingContent(source);
 if(source.workerProfile?.latitude!=null&&source.workerProfile.longitude!=null)nearestDeliveryCity(source.workerProfile.latitude,source.workerProfile.longitude);
 const fullReview=await profileReviewSource(profile.id,session.tenantId);
 const newFiles=fullReview.files.some(file=>!source.workerProfile?.listingCheckedAt||file.createdAt>source.workerProfile.listingCheckedAt);
 if(current.listing?.listed&&source.workerProfile?.listingContentHash===review.hash&&!newFiles)return current;
 await reviewWholeProfile(fullReview);
 return prisma.$transaction(async tx=>{
  // Account text/logo edits do not increment the role-profile revision.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
  await tx.$queryRaw`SELECT "profileId" FROM "WorkerProfile" WHERE "profileId"=${profile.id} FOR UPDATE`;
  const fresh=await snapshot(tx,profile.id,session.tenantId);
  if(fresh.revision!==revision)throw conflict();
  const latest=await tx.domainProfile.findUniqueOrThrow({where:{id:profile.id},include:workerListingInclude});
  if(latest.user.status!=='ACTIVE'||workerListingContent(latest).hash!==review.hash||latest.user.updatedAt.getTime()!==fullReview.user.updatedAt.getTime())throw conflict();
  assertListable(fresh,fresh.listing?.status);
  await bump(tx,fresh,session.userId,fresh.verification,'Profile listed after automated adult-content check');
  await tx.$queryRaw`SELECT id FROM "WorkspaceItem" WHERE "ownerId"=${session.userId} AND "tenantId"=${session.tenantId} AND collection='WORKER_PROFILES' FOR UPDATE`;
  const record=await tx.workspaceItem.findFirst({where:{tenantId:session.tenantId,ownerId:session.userId,collection:'WORKER_PROFILES'},orderBy:{createdAt:'asc'}});
  assertListable(fresh,record?.status);
  await tx.workerProfile.update({where:{profileId:profile.id},data:{listingContentHash:review.hash,listingCheckedAt:new Date()}});
  await syncWorkerListing(tx,profile.id);
  const listed=await tx.workspaceItem.findFirstOrThrow({where:{tenantId:session.tenantId,ownerId:session.userId,collection:'WORKER_PROFILES',status:{in:['AVAILABLE','BUSY']},publicAt:{not:null}}});
  await tx.workspaceEvent.create({data:{tenantId:session.tenantId,itemId:listed.id,actorId:session.userId,action:'WORKER_PROFILE_LISTED',fromStatus:record?.status??null,toStatus:listed.status,metadata:{provider:'GEMINI',policy:'ADULT_ONLY',contentHash:review.hash}}});
  return snapshot(tx,profile.id,session.tenantId);
 });
}
