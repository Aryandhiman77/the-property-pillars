/** Read-only local audit; historical descriptions and category identities are never rewritten. */
import assert from "node:assert/strict";
import {writeFile,readFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
const masters=await prisma.masterItem.findMany({where:{kind:{in:["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"]}},orderBy:{id:"asc"}});
const profiles=await prisma.domainProfile.findMany({where:{role:"PROFESSIONAL"},orderBy:{id:"asc"},select:{id:true,userId:true,revision:true,verification:true,updatedAt:true,professionalProfile:true,choices:{orderBy:[{field:"asc"},{masterId:"asc"}],select:{field:true,masterId:true}}}});
const listings=await prisma.workspaceItem.findMany({where:{collection:"SERVICE_PROFILES"},orderBy:{id:"asc"},select:{id:true,tenantId:true,ownerId:true,title:true,status:true,publicAt:true,data:true,updatedAt:true}});
const offers=await prisma.professionalService.findMany({orderBy:{id:"asc"}});
const snapshot=JSON.stringify({masters,profiles,listings,offers});
if(process.argv.includes("--verify")){
 const before=JSON.parse(await readFile("tmp/professional-services-before.json","utf8"));
 assert.deepEqual(JSON.parse(JSON.stringify({profiles,listings,offers})),{profiles:before.profiles,listings:before.listings,offers:before.offers});
 for(const row of before.masters)assert.deepEqual(JSON.parse(JSON.stringify(masters.find(master=>master.id===row.id))),row);
 console.log(`PASS ${profiles.length} professional profiles, ${listings.length} historical listings, ${offers.length} service offers and all ${before.masters.length} original master identities/values unchanged.`);
}else{
 await writeFile("tmp/professional-services-before.json",snapshot);
 const report={profiles:profiles.length,listings:listings.length,published:listings.filter(row=>row.status==="PUBLISHED"&&row.publicAt).length,serviceOffers:offers.length,categories:masters.filter(row=>row.tenantId===env.PUBLIC_TENANT_ID).map(row=>({id:row.id,kind:row.kind,code:row.code,name:row.name,parentId:row.parentId,active:row.active})),legacyServiceTypes:listings.map(row=>({id:row.id,serviceType:(row.data as Record<string,unknown>).serviceType})),historicalFocusCount:profiles.filter(row=>row.professionalProfile?.serviceFocus).length,reraAnswerCount:profiles.filter(row=>row.professionalProfile?.reraRegistered!=null).length};
 await writeFile("tmp/professional-services-audit.json",JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
await prisma.$disconnect();
