import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import request from "supertest";
import type {UserRole,WorkspaceCollection} from "@prisma/client";

test("postal city/county scope is shared by homepage feeds, category counts and paginated directories",{skip:process.env.RUN_LOCATION_SCOPE_CHECK!=="1",timeout:180000},async()=>{
  const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{env}=await import("../src/config/env.js");
  const url=new URL(env.DATABASE_URL);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"55433");
  const tenant=await db.tenant.create({data:{id:"location-scope-"+randomUUID(),name:"Isolated location discovery verification"}}),old=env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID=tenant.id;
  const places=[JSON.stringify({kind:"city",value:"Ambala",context:"Haryana",country:"IN"}),JSON.stringify({kind:"city",value:"Ambala Cantt",context:"Haryana",country:"IN"})];
  const get=async(path:string)=> (await request(app).get("/api/v1/public/"+path).query({place:places,country:"IN"}).expect(200)).body.data;
  const local=new Set<string>();
  try{
    await db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code:"LOCATION_CEMENT",name:"Local cement"}});
    for(const [city,state,country] of [["Ambala","Haryana","IN"],["Delhi","Delhi","IN"],["Ambala","Haryana","US"]]){
      for(const [role,collection,status] of [["BUILDER","PROPERTIES","PUBLISHED"],["DEALER","DEALER_PROFILES","VERIFIED"],["PROFESSIONAL","SERVICE_PROFILES","PUBLISHED"],["VENDOR","MATERIAL_PRODUCTS","PUBLISHED"],["OWNER","JOBS","PUBLISHED"],["BLUE_COLLAR_WORKER","WORKER_PROFILES","AVAILABLE"]] as [UserRole,WorkspaceCollection,string][]){
        const user=await db.user.create({data:{tenantId:tenant.id,fullName:`Scope ${role} ${city} ${country}`,role,featuredAt:new Date()}});
        if(["DEALER","PROFESSIONAL","VENDOR","BLUE_COLLAR_WORKER"].includes(role))await db.domainProfile.create({data:{userId:user.id,role:role as "DEALER"|"PROFESSIONAL"|"VENDOR"|"BLUE_COLLAR_WORKER",verification:"VERIFIED",...(role==="BLUE_COLLAR_WORKER"?{workerProfile:{create:{rate:250,currency:"INR"}}}:{})}});
        const row=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection,status,publicAt:new Date(),title:user.fullName,
          data:{city,state,countryCode:country,category:"LOCATION_CEMENT",unit:"BAG",brand:"Scope",availabilityStatus:"IN_STOCK",pricingType:"FIXED",indicativePrice:350,currency:"INR",citiesServed:[city],deliveryCities:[city],trade:"Carpenter",publicLatitude:30.4,publicLongitude:76.8,mediaUrls:[]}}});
        if(city==="Ambala"&&country==="IN")local.add(row.id);
      }
    }
    for(const route of ["properties/search","dealers/search","professionals/search","jobs/search","materials/search","workers/search"]){
      const result=await get(route);assert.equal(result.total,1,route);assert.equal(result.items.length,1,route);assert.match(result.items[0].title,/Ambala IN$/,route);
    }
    const builders=await get("top-builders");assert.equal(builders.length,1);assert.match(builders[0].name,/Ambala IN$/);
    const featured=await get("featured-accounts");assert(featured.length>=3);assert(featured.every((row:{fullName:string})=>row.fullName.endsWith("Ambala IN")));
    const categories=await get("materials/categories");assert.equal(categories.length,1);assert.equal(categories[0].code,"LOCATION_CEMENT");assert.equal(categories[0].count,1);
    const recommendations=(await request(app).post("/api/v1/public/properties/recommendations").set("Origin",env.allowedOrigins[0]!).send({places:places.map(p=>JSON.parse(p)),country:"IN",page:1,interests:[]})).body.data;
    assert.equal(recommendations.items.length,1);assert(local.has(recommendations.items[0].id));
    // Real imported records often have a city/country but no state. Catalogue
    // names can also differ from the postal label (Ambala vs Ambala Sadar).
    for(const [role,collection,status] of [["BUILDER","PROPERTIES","PUBLISHED"],["DEALER","DEALER_PROFILES","VERIFIED"],["PROFESSIONAL","SERVICE_PROFILES","PUBLISHED"],["VENDOR","MATERIAL_PRODUCTS","PUBLISHED"],["OWNER","JOBS","PUBLISHED"],["BLUE_COLLAR_WORKER","WORKER_PROFILES","AVAILABLE"]] as [UserRole,WorkspaceCollection,string][]){
      for(const wrongState of [false,true]){
        const user=await db.user.create({data:{tenantId:tenant.id,fullName:(wrongState?"Wrong state ":"Legacy ")+role+" Ambala IN",role,featuredAt:new Date()}});
        if(["DEALER","PROFESSIONAL","VENDOR","BLUE_COLLAR_WORKER"].includes(role))await db.domainProfile.create({data:{userId:user.id,role:role as "DEALER"|"PROFESSIONAL"|"VENDOR"|"BLUE_COLLAR_WORKER",verification:"VERIFIED",...(role==="BLUE_COLLAR_WORKER"?{workerProfile:{create:{rate:250,currency:"INR"}}}:{})}});
        await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection,status,publicAt:new Date(),title:user.fullName,data:{city:role==="VENDOR"&&!wrongState?"Ambala Sadar":"Ambala",...(wrongState?{state:"Punjab"}:{}),countryCode:"IN",category:"LOCATION_CEMENT",unit:"BAG",brand:"Scope",citiesServed:["Ambala"],trade:"Carpenter",currency:"INR",publicLatitude:30.4,publicLongitude:76.8}}});
      }
    }
    for(const route of ["properties/search","dealers/search","professionals/search","jobs/search","materials/search","workers/search"]){
      const result=await get(route);assert.equal(result.total,2,route+" must include missing-state city matches");
      assert(result.items.every((row:{title:string})=>!row.title.startsWith("Wrong state")),route+" must exclude explicitly different states");
    }
    assert.equal((await get("top-builders")).length,2);
    assert.equal((await get("materials/categories"))[0].count,2);
    const after=(await request(app).post("/api/v1/public/properties/recommendations").set("Origin",env.allowedOrigins[0]!).send({places:places.map(p=>JSON.parse(p)),country:"IN",page:1,interests:[]}).expect(200)).body.data;
    assert.equal(after.total,2);assert(after.items.every((row:{title:string})=>!row.title.startsWith("Wrong state")));
    const preference={nearCity:"Ambala",nearCounty:"Ambala Cantt",nearState:"Haryana",nearCountry:"IN"};
    for(const route of ["properties/search","dealers/search","professionals/search","jobs/search","materials/search","workers/search"]){
      const defaults=(await request(app).get("/api/v1/public/"+route).query(preference).expect(200)).body.data;
      assert.equal(defaults.total,5,route+" preference must retain other locations");
      assert(defaults.items.slice(0,2).every((row:{title:string})=>/^(Scope|Legacy).*Ambala IN$/.test(row.title)),route+" must put matching city/state first");
      const search=(await request(app).get("/api/v1/public/"+route).query({...preference,q:"Delhi"}).expect(200)).body.data;
      assert.equal(search.total,1,route+" search must ignore current-location priority");assert.match(search.items[0].title,/Delhi IN$/);
      const selected=(await request(app).get("/api/v1/public/"+route).query({...preference,place:JSON.stringify({kind:"city",value:"Delhi",context:"Delhi",country:"IN"})}).expect(200)).body.data;
      assert.equal(selected.total,1,route+" selected city must override current location");assert.match(selected.items[0].title,/Delhi IN$/);
    }
    const rec=(await request(app).post("/api/v1/public/properties/recommendations").set("Origin",env.allowedOrigins[0]!).send({...preference,page:1,interests:[]}).expect(200)).body.data;
    assert.equal(rec.total,5);assert(rec.items.slice(0,2).every((row:{title:string})=>/^(Scope|Legacy).*Ambala IN$/.test(row.title)));
    const buildersDefault=(await request(app).get("/api/v1/public/top-builders").query(preference).expect(200)).body.data;
    assert.equal(buildersDefault.length,5);assert(buildersDefault.slice(0,2).every((row:{name:string})=>/^(Scope|Legacy).*Ambala IN$/.test(row.name)));
    const empty=(await request(app).get("/api/v1/public/materials/categories").query({place:JSON.stringify({kind:"city",value:"No Listed City",country:"IN"})}).expect(200)).body.data;assert.deepEqual(empty,[]);
  }finally{
    env.PUBLIC_TENANT_ID=old;
    await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
    await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
    await db.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
    await db.masterItem.deleteMany({where:{tenantId:tenant.id}});
    await db.tenant.delete({where:{id:tenant.id}});
    await (await import("../src/skilled-services/runtime.js")).closeServiceRedis();
    await db.$disconnect();
  }
});
