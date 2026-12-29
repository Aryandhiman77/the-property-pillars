import type {Prisma} from "@prisma/client";
import {canonicalMaterialCategory,catalogueKey} from "@the-property-pillar/contracts";
import {ApiError} from "../utils/api-error.js";

export async function assertDistinctMaterialCategory(tx:Prisma.TransactionClient,tenantId:string,code:string,name:string,exceptId?:string) {
 const entries=await tx.masterItem.findMany({where:{tenantId,kind:"MATERIAL_CATEGORY",active:true,...(exceptId?{id:{not:exceptId}}:{})},select:{id:true,code:true,name:true}});
 const duplicate=entries.find(entry=>catalogueKey(entry.code)===catalogueKey(code)||catalogueKey(entry.name)===catalogueKey(name));
 if(duplicate)throw new ApiError(409,"DUPLICATE_CATEGORY","This material category already exists. Update the existing category instead.",{name:["Use the existing category: "+duplicate.name],code:["This would duplicate "+duplicate.code+"."]});
}

/** Read-only review candidates. Similar names/search aliases are not evidence
 * of identity and must never move product, supplier or enquiry references. */
export async function reviewMaterialCategories(tx:Prisma.TransactionClient,tenantId:string) {
 const rows=await tx.masterItem.findMany({where:{tenantId,kind:"MATERIAL_CATEGORY"},orderBy:{createdAt:"asc"}});
 return rows.flatMap(row=>{
  const candidate=canonicalMaterialCategory(row.code,row.name);
  return candidate&&candidate.value!==row.code?[{id:row.id,code:row.code,candidate:candidate.value,requiresProductReview:true}]:[];
 });
}
