import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma} from "../src/database/prisma.js";
import {propertyCategoryCards,propertyBudgetTiers} from "@the-property-pillar/contracts";

test("home category and budget counts match public search, country, city and transaction filters",{skip:process.env.RUN_HOMEPAGE_CHECK!=="1",timeout:60000},async()=>{
 assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:"Section 15 isolated home checks"}}),foreign=await prisma.tenant.create({data:{name:"Section 15 foreign home checks"}}),previous=env.PUBLIC_TENANT_ID;
 env.PUBLIC_TENANT_ID=tenant.id;
 try{
  const owner=await prisma.user.create({data:{tenantId:tenant.id,role:"OWNER",fullName:"Isolated property poster"}});
  const make=(id:string,change:Record<string,unknown>={},extra:Record<string,unknown>={})=>prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"PROPERTIES",title:id,status:"PUBLISHED",publicAt:new Date(),pricePerSqft:9000,data:{listingIntent:"SALE",propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT",priceMode:"FIXED",price:900000,areaValue:100,areaUnit:"SQFT",currency:"INR",countryCode:"IN",city:"Ambala",...change},...extra} as never});
  await make("Home apartment");await make("Home villa",{propertyType:"VILLA",price:1500000},{pricePerSqft:15000});
  await make("Home plot",{propertyType:"RESIDENTIAL_PLOT",propertyCategory:"PLOT_LAND",city:"Noida",price:2000000},{pricePerSqft:20000});
  await make("UK studio",{propertyType:"STUDIO_APARTMENT",countryCode:"GB",city:"London",currency:"GBP"});
  await make("Legacy Indian townhouse",{propertyType:"TOWNHOUSE",countryCode:null,city:"Chandigarh",price:700000},{pricePerSqft:7000});
  await make("Rental apartment",{listingIntent:"RENT"});await make("Quote apartment",{priceMode:"ON_REQUEST",price:null},{pricePerSqft:null});
  await make("Hidden draft",{},{status:"DRAFT"});await make("Hidden private",{},{publicAt:null});
  await make("Foreign tenant",{},{tenantId:foreign.id});
  const get=async(path:string,query:Record<string,string>={})=>(await request(app).get("/api/v1/public/properties/"+path).query(query).expect(200)).body.data;
  const counts=await get("categories",{country:"GB",locationMode:"all"});assert.equal(counts.apartment,1);assert.equal(counts.villa,0);
  const british=await get("search",{country:"GB",locationMode:"all",types:propertyCategoryCards.apartment.join(",")});assert.equal(british.total,counts.apartment);
  const budgets=await get("navigation/budgets",{country:"IN",locationMode:"all"});assert.deepEqual(budgets,{affordable:2,mid:1,luxury:1});
  for(const budget of propertyBudgetTiers){const results=await get("search",{country:"IN",locationMode:"all",budget,intent:"SALE",currency:"INR"});assert.equal(results.total,budgets[budget]);}
  const place=JSON.stringify({kind:"city",value:"Ambala",country:"IN"});
  assert.deepEqual(await get("navigation/budgets",{place,country:"IN"}),{affordable:1,mid:1,luxury:0});
  assert.deepEqual(await get("navigation/budgets",{country:"GB",locationMode:"all"}),{affordable:0,mid:0,luxury:0});
  assert.equal((await get("categories",{place,country:"IN"})).apartment,3);
  env.PUBLIC_TENANT_ID="section-15-absent-tenant";
  assert(Object.values(await get("categories")).every(count=>count===0));
  assert.deepEqual(await get("navigation/budgets"),{affordable:0,mid:0,luxury:0});
 }finally{env.PUBLIC_TENANT_ID=previous;await prisma.workspaceItem.deleteMany({where:{tenantId:{in:[tenant.id,foreign.id]}}});await prisma.tenant.deleteMany({where:{id:{in:[tenant.id,foreign.id]}}});await prisma.$disconnect();}
});
