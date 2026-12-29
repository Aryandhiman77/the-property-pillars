import type {Prisma} from "@prisma/client";
import {recruitmentCategories} from "@the-property-pillar/contracts";
import {masterSeed} from "./masters.js";
/** Add missing vacancy categories without renaming, reclassifying or merging. */
export async function syncRecruitmentCatalogue(tx:Prisma.TransactionClient,tenantId:string){
 const existing=await tx.masterItem.findMany({where:{tenantId,kind:"JOB_CATEGORY"}});
 const missing=recruitmentCategories.filter(row=>!existing.some(master=>master.code===row.code||[row.name,...row.legacyNames].some(name=>name.toLowerCase()===master.name.toLowerCase())));
 const result=await tx.masterItem.createMany({data:missing.map(row=>masterSeed(tenantId,"JOB_CATEGORY",row.code,row.name)),skipDuplicates:true});
 return {added:result.count,preserved:existing.length};
}
