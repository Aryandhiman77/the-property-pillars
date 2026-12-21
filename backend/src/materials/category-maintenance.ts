import type {Prisma} from "@prisma/client";
import {canonicalMaterialCategory,materialCategoryImage,materialCategories} from "@the-property-pillar/contracts";
import {ApiError} from "../utils/api-error.js";

export async function assertDistinctMaterialCategory(tx:Prisma.TransactionClient,tenantId:string,code:string,name:string,exceptId?:string) {
 const canonical=canonicalMaterialCategory(code,name);
 const entries=await tx.masterItem.findMany({where:{tenantId,kind:"MATERIAL_CATEGORY",active:true,...(exceptId?{id:{not:exceptId}}:{})},select:{id:true,code:true,name:true}});
 const duplicate=entries.find(entry=>(canonical&&canonicalMaterialCategory(entry.code,entry.name)?.value===canonical.value)||entry.name.normalize("NFKC").trim().toLocaleLowerCase()===name.normalize("NFKC").trim().toLocaleLowerCase());
 if(duplicate)throw new ApiError(409,"DUPLICATE_CATEGORY","This material category already exists. Update the existing category instead.",{name:["Use the existing category: "+duplicate.name],code:["This would duplicate "+duplicate.code+"."]});
}

/** Keep legacy IDs for old links/audits, but move their references and remove
 * duplicate aliases from the active catalogue. This runs once per catalogue version. */
export async function reconcileMaterialCategories(tx:Prisma.TransactionClient,tenantId:string) {
 const rows=await tx.masterItem.findMany({where:{tenantId,kind:"MATERIAL_CATEGORY"},orderBy:{createdAt:"asc"}});
 const products=await tx.workspaceItem.findMany({where:{tenantId,collection:{in:["MATERIAL_PRODUCTS","MATERIAL_RFQS","MATERIAL_QUOTES"]}},select:{id:true,data:true}});
 const merged:{from:string;to:string}[]=[];
 for(const entry of materialCategories) {
  const candidate=rows.find(row=>row.code===entry.value);if(!candidate)continue;
  const target=candidate;
  if(!target.imageUrl)await tx.masterItem.update({where:{id:target.id},data:{imageUrl:materialCategoryImage(entry.value)}});
  const aliases=rows.filter(row=>row.id!==target.id&&canonicalMaterialCategory(row.code,row.name)?.value===entry.value);
  for(const alias of aliases) {
   await tx.materialProduct.updateMany({where:{tenantId,categoryId:alias.id},data:{categoryId:target.id}});
   await tx.materialRFQItem.updateMany({where:{categoryId:alias.id,rfq:{tenantId}},data:{categoryId:target.id}});
   await tx.productSpecificationDefinition.updateMany({where:{tenantId,categoryId:alias.id},data:{categoryId:target.id}});
   await tx.masterItem.updateMany({where:{tenantId,parentId:alias.id},data:{parentId:target.id}});
   const choices=await tx.profileChoice.findMany({where:{masterId:alias.id,profile:{user:{tenantId}}},select:{profileId:true,field:true}});
   if(choices.length){
    await tx.profileChoice.createMany({data:choices.map(choice=>({...choice,masterId:target.id})),skipDuplicates:true});
    await tx.profileChoice.deleteMany({where:{masterId:alias.id,profile:{user:{tenantId}}}});
   }
   function remap(value:Prisma.JsonValue):Prisma.JsonValue {
    if(Array.isArray(value))return value.map(remap);
    if(!value||typeof value!=="object")return value;
    return Object.fromEntries(Object.entries(value).map(([key,child])=>{
     if(["categoryId","materialCategory","category","categoryCode","categoryName"].includes(key)&&typeof child==="string"&&[alias.id,alias.code,alias.name].includes(child))
      return [key,key==="categoryId"?target.id:key==="categoryName"?target.name:target.code];
     return [key,child===undefined?null:remap(child)];
    }));
   }
   for(const product of products){
    const data=remap(product.data);
    if(JSON.stringify(data)!==JSON.stringify(product.data)){
     await tx.workspaceItem.update({where:{id:product.id},data:{data:data as Prisma.InputJsonValue}});
     product.data=data;
    }
   }
   await tx.masterItem.update({where:{id:alias.id},data:{active:false,imageUrl:alias.imageUrl||materialCategoryImage(entry.value)}});
   merged.push({from:alias.code,to:target.code});
  }
 }
 for(const row of rows.filter(row=>!row.imageUrl&&!canonicalMaterialCategory(row.code,row.name)))
  await tx.masterItem.update({where:{id:row.id},data:{imageUrl:materialCategoryImage("OTHER")}});
 return merged;
}
