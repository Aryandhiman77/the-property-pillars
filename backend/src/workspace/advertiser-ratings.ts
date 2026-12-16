import {Prisma,type UserRole} from "@prisma/client";
import {workspacePrisma as db} from "./db.js";
import {completedInquiryStatuses} from "@the-property-pillar/contracts";

export const successfulInquiryStatuses: string[] = [...completedInquiryStatuses];
export const reviewableAdvertiserRoles:UserRole[]=["DEALER","BUILDER","PROFESSIONAL","BLUE_COLLAR_WORKER","VENDOR"];
export function reviewRoleAllowed(reviewer:{id:string;role:string},advertiser:{id:string;role:string}){
  return reviewer.id!==advertiser.id&&reviewableAdvertiserRoles.includes(advertiser.role as UserRole)&&reviewer.role!=="ADMIN"&&reviewer.role!==advertiser.role;
}
export const peerReviewMessages:Partial<Record<UserRole,string>>={DEALER:"Dealers cannot review other dealers.",BUILDER:"Builders cannot review other builders.",PROFESSIONAL:"Professionals cannot review other professionals.",BLUE_COLLAR_WORKER:"Skilled workers cannot review other skilled workers.",VENDOR:"Material vendors cannot review other material vendors."};
export function publicReviewWhere(tenantId:string,advertiserId?:string):Prisma.AdvertiserReviewWhereInput {
  return {tenantId,hiddenAt:null,...(advertiserId?{advertiserId}:{}),advertiser:{tenantId,status:"ACTIVE",role:{in:reviewableAdvertiserRoles}},
    reviewer:{tenantId,status:"ACTIVE",role:{not:"ADMIN"}},inquiry:{tenantId,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES"]},OR:[{status:{in:successfulInquiryStatuses}},{skilledService:{status:"COMPLETED",otpUsedAt:{not:null}}}]},
    NOT:{OR:reviewableAdvertiserRoles.map(role=>({advertiser:{role},reviewer:{role}}))}};
}
export async function advertiserRatings(tenantId:string,ids:string[]){
  const result=new Map<string,{rating:number;reviewCount:number}>();if(!ids.length)return result;
  const rows=await db.advertiserReview.groupBy({by:["advertiserId"],where:{...publicReviewWhere(tenantId),advertiserId:{in:ids}},_avg:{stars:true},_count:{_all:true}});
  for(const row of rows)result.set(row.advertiserId,{rating:Number(row._avg.stars!.toFixed(1)),reviewCount:row._count._all});
  return result;
}
