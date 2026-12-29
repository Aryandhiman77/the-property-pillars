import type {Prisma} from "@prisma/client";
import {recommendedWorkerTrades} from "@the-property-pillar/contracts";
import {masterSeed} from "./masters.js";
export async function syncWorkerCatalogue(tx:Prisma.TransactionClient,tenantId:string){
 const existing=await tx.masterItem.findMany({where:{tenantId,kind:"TRADE"}});
 const missing=recommendedWorkerTrades.filter(row=>!existing.some(master=>master.code===row.code||master.name.trim().toLowerCase()===row.name.toLowerCase()));
 if(missing.length)await tx.masterItem.createMany({data:missing.map(row=>masterSeed(tenantId,"TRADE",row.code,row.name)),skipDuplicates:true});
 return {added:missing.length,preserved:existing.length};
}
