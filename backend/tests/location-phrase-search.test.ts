import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import request from "supertest";
import type {UserRole,WorkspaceCollection} from "@prisma/client";
import {parseLocationSearch,normalizeLocationSearchInput,normalizeLocationSearchParams} from "@the-property-pillar/contracts";
import {materialSearchQuery} from "../src/workspace/material-directory.js";
import {dealerQuery} from "../src/workspace/dealer-directory.js";
import {workerDiscoveryQuery} from "../src/skilled-services/discovery.js";

test("in separates item keywords and deduplicated locations without matching inside words",()=>{
 assert.deepEqual(parseLocationSearch("cement in Ambala","materials"),{keyword:"cement",locations:["Ambala"]});
 assert.deepEqual(parseLocationSearch("  Properties IN Chandigarh, Panchkula and chandigarh  ","properties"),{keyword:"",locations:["Chandigarh","Panchkula"]});
 assert.deepEqual(parseLocationSearch("walk in interview in Delhi","jobs"),{keyword:"walk in interview",locations:["Delhi"]});
 for(const value of ["interior designer","2-in-1 cement","properties in","in Ambala"])assert.equal(parseLocationSearch(value,"properties"),null);
 for(const [directory,prefix] of [["properties","properties"],["materials","building materials"],["professionals","professionals"],["workers","skilled workers"],["dealers","property dealers"],["builders","builders"],["jobs","jobs"],["projects","builder projects"]]){
  assert.equal(parseLocationSearch(prefix+" in Chandigarh",directory)?.keyword,"",directory);
 }
 const params=normalizeLocationSearchParams(new URLSearchParams({q:"cement in Ambala",nearCity:"Delhi",category:"CEMENT",page:"2"}),"materials");
 assert.equal(params.get("q"),"cement");assert.equal(params.get("nearCity"),null);assert.equal(params.get("category"),"CEMENT");assert.equal(params.get("page"),"2");
 assert.deepEqual(JSON.parse(params.get("place")!),{kind:"city",value:"Ambala"});
 assert.deepEqual(normalizeLocationSearchInput({q:"cement in Ambala",city:"Noida"},"materials"),{q:"cement in Ambala",city:"Noida"});
 const once=normalizeLocationSearchInput({q:"walk in interview in Delhi"},"jobs");
 assert.deepEqual(normalizeLocationSearchInput(once,"jobs"),once);
 assert.equal((normalizeLocationSearchInput({q:["cement in Ambala"]},"materials") as {q:unknown}).q instanceof Array,true);
});

test("directory schemas normalize phrases before applying keyword and location filters",()=>{
 const material=materialSearchQuery.parse({q:"cement in Ambala",nearCity:"Delhi"});
 assert.equal(material.q,"cement");assert.deepEqual(material.place,[{kind:"city",value:"Ambala"}]);
 const dealers=dealerQuery.parse({q:"property dealers in Chandigarh, Panchkula"});
 assert.equal(dealers.q,undefined);assert.deepEqual(dealers.place.map(p=>p.value),["Chandigarh","Panchkula"]);
 const workers=workerDiscoveryQuery.parse({q:"carpenter in Ambala"});
 assert.equal(workers.q,"carpenter");assert.equal(workers.place[0]?.value,"Ambala");
});

test("all public directories apply phrase keywords AND cities, ignoring the default device city",{skip:process.env.RUN_LOCATION_PHRASE_CHECK!=="1",timeout:180000},async()=>{
 const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{env}=await import("../src/config/env.js");
 const url=new URL(env.DATABASE_URL);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"55433");
 const tenant=await db.tenant.create({data:{id:"phrase-search-"+randomUUID(),name:"Isolated phrase search verification"}}),previous=env.PUBLIC_TENANT_ID;
 env.PUBLIC_TENANT_ID=tenant.id;
 const get=async(path:string,q:string)=>(await request(app).get("/api/v1/public/"+path).query({q,nearCity:"Delhi",nearCountry:"IN"}).expect(200)).body.data;
 try{
  await db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code:"PHRASE_CEMENT",name:"Cement"}});
  for(const city of ["Ambala","Chandigarh","Panchkula","Delhi"]){
   for(const [role,collection,status] of [["BUILDER","PROPERTIES","PUBLISHED"],["DEALER","DEALER_PROFILES","VERIFIED"],["PROFESSIONAL","SERVICE_PROFILES","PUBLISHED"],["VENDOR","MATERIAL_PRODUCTS","PUBLISHED"],["OWNER","JOBS","PUBLISHED"],["BLUE_COLLAR_WORKER","WORKER_PROFILES","AVAILABLE"]] as [UserRole,WorkspaceCollection,string][]){
    const user=await db.user.create({data:{tenantId:tenant.id,fullName:"Phrase "+role+" "+city,role}});
    if(["DEALER","PROFESSIONAL","VENDOR","BLUE_COLLAR_WORKER"].includes(role))await db.domainProfile.create({data:{userId:user.id,role:role as "DEALER"|"PROFESSIONAL"|"VENDOR"|"BLUE_COLLAR_WORKER",verification:"VERIFIED",...(role==="BLUE_COLLAR_WORKER"?{workerProfile:{create:{rate:250,currency:"INR"}}}:{})}});
    await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection,status,publicAt:new Date(),title:"Cement "+user.fullName,
     data:{city,countryCode:"IN",category:"PHRASE_CEMENT",unit:"BAG",indicativePrice:350,currency:"INR",citiesServed:[city],deliveryCities:[city],trade:"Carpenter",serviceType:"Architect",mediaUrls:[]}}});
    if(role==="BUILDER"){
     const builder=await db.domainProfile.create({data:{userId:user.id,role:"BUILDER",verification:"VERIFIED",builderProfile:{create:{brandName:user.fullName}}}});
     const row=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection:"BUILDER_PROJECTS",status:"PUBLISHED",publicAt:new Date(),title:"Phrase project "+city,data:{city,countryCode:"IN"}}});
     await db.builderProject.create({data:{id:row.id,tenantId:tenant.id,builderProfileId:builder.id,reference:row.id,slug:row.id,name:"Phrase project "+city,cityName:city,moderation:"APPROVED",publication:"PUBLISHED"}});
    }
   }
  }
  for(const [path,prefix] of [["properties/search","properties"],["materials/search","materials"],["professionals/search","professionals"],["workers/search","workers"],["dealers/search","property dealers"],["jobs/search","jobs"],["builders/search","builders"],["new-projects","builder projects"]]){
   const single=await get(path,prefix+" in Ambala");assert.equal(single.total,1,path);assert.match(single.items[0].title||single.items[0].name,/Ambala$/);
   const multiple=await get(path,prefix+" in Chandigarh, Panchkula");assert.equal(multiple.total,2,path);assert(multiple.items.every((row:{title?:string;name?:string})=>/Chandigarh$|Panchkula$/.test(row.title||row.name||"")),path);
   console.log("Verified phrase locations:",path);
  }
  for(const [path,keyword] of [["materials/search","cement"],["workers/search","carpenter"],["professionals/search","architect"]]){
   assert.equal((await get(path,keyword+" in Ambala")).total,1,path);
   assert.equal((await get(path,"unmatchedkeyword in Ambala")).total,0,path);
  }
  assert.equal((await get("new-projects","Phrase project in Ambala")).total,1);
 }finally{
  env.PUBLIC_TENANT_ID=previous;
  await db.builderProject.deleteMany({where:{tenantId:tenant.id}});
  await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
  await db.masterItem.deleteMany({where:{tenantId:tenant.id}});
  await db.tenant.delete({where:{id:tenant.id}});
  await (await import("../src/skilled-services/runtime.js")).closeServiceRedis();
  await db.$disconnect();
 }
});
