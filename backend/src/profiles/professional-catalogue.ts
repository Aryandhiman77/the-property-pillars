import type {Prisma} from "@prisma/client";
import {recommendedProfessionalServices} from "@the-property-pillar/contracts";
import {masterSeed} from "./masters.js";
/** Add missing choices only. Existing IDs, parents, names, aliases and active flags stay untouched. */
export async function syncProfessionalCatalogue(tx:Prisma.TransactionClient,tenantId:string){
  const existing=await tx.masterItem.findMany({where:{tenantId,kind:"PROFESSIONAL_CATEGORY"}});
  const additions=recommendedProfessionalServices.filter(service=>!existing.some(row=>row.code===service.code||row.name.trim().toLowerCase()===service.name.toLowerCase()));
  if(additions.length)await tx.masterItem.createMany({data:additions.map(service=>({...masterSeed(tenantId,"PROFESSIONAL_CATEGORY",service.code,service.name),active:false})),skipDuplicates:true});
  return {added:additions.length,inactiveByDefault:true};
}
