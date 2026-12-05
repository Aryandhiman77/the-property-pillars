import type {Prisma,WorkspaceItem} from "@prisma/client";
import {ApiError} from "../utils/api-error.js";

export function assertIndividualPropertyKind(data:Record<string,unknown>){
  if(data.listingKind!=null&&data.listingKind!=="Individual property")
    throw new ApiError(422,"PROJECT_EDITOR_REQUIRED","This form accepts individual properties only. Builders must use the project editor to list a project.",{listingKind:["Choose Individual property, or open the Builder project editor."]});
}
export function commercialProjectUnit(data:Record<string,unknown>,projectId?:string|null){
  return String(data.propertyCategory).toUpperCase()==="COMMERCIAL"&&Boolean(projectId||String(data.projectOrSociety??"").trim());
}
export async function assertPropertySubmissionPolicy(tx:Prisma.TransactionClient,item:WorkspaceItem,projectId?:string|null){
  const data=(item.data??{}) as Record<string,unknown>;
  assertIndividualPropertyKind(data);
  if(!item.ownerId||!["PENDING_REVIEW","APPROVED","PUBLISHED"].includes(item.status)||!commercialProjectUnit(data,projectId))return;
  const owner=await tx.user.findFirst({where:{id:item.ownerId,tenantId:item.tenantId},select:{role:true}});
  if(owner?.role!=="DEALER")return;
  const profile=await tx.dealerProfile.findFirst({where:{profile:{userId:item.ownerId,user:{tenantId:item.tenantId}}},select:{reraRegistered:true,reraNumber:true}});
  if(profile?.reraRegistered!==true||!profile.reraNumber?.trim())
    throw new ApiError(422,"AGENT_RERA_REQUIRED","Add your RERA agent registration number in your profile before submitting a commercial-project property.",{reraNumber:["A RERA agent registration number is required in your Dealer profile for commercial-project listings."]});
}
