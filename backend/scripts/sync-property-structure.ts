import {propertyStructureAdditions} from "@the-property-pillar/contracts";
import {prisma} from "../src/database/prisma.js";
import {masterSeed} from "../src/profiles/masters.js";

// Add missing choices only. Never rename, reparent or reclassify existing records.
const apply=process.argv.includes("--apply"),target=new URL(process.env.DATABASE_URL!);
if(apply&&!['localhost','127.0.0.1','::1'].includes(target.hostname))throw new Error('This rollout command is restricted to the local database.');
try{
 const parents=await prisma.masterItem.findMany({where:{kind:"PROPERTY_CATEGORY",code:"COMMERCIAL"}}),created=[];
 for(const parent of parents)for(const item of propertyStructureAdditions){
  const existing=await prisma.masterItem.findFirst({where:{tenantId:parent.tenantId,kind:"PROPERTY_TYPE",OR:[{code:item.code},{name:{equals:item.name,mode:"insensitive"}},{catalogue:{path:["aliases"],array_contains:[item.name]}}]}});
  if(existing)continue;
  const row=masterSeed(parent.tenantId,"PROPERTY_TYPE",item.code,item.name,parent.id);
  if(apply)await prisma.masterItem.createMany({data:[row],skipDuplicates:true});
  created.push({tenantId:parent.tenantId,id:row.id,code:row.code,parentId:parent.id});
 }
 console.log(JSON.stringify({apply,created},null,2));
}finally{await prisma.$disconnect();}
