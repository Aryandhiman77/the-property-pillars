import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import request from "supertest";

test("property and project saves retain compact amounts with numeric prices for filters",{skip:process.env.RUN_PRICE_AMOUNT_CHECK!=="1",timeout:180000},async()=>{
 const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{env}=await import("../src/config/env.js"),{sessionService}=await import("../src/services/session.service.js"),{projectStates}=await import("../src/projects/legacy.js");
 const database=new URL(env.DATABASE_URL);assert.equal(database.hostname,"127.0.0.1");assert.equal(database.port,"55433");
 async function cleanup(id:string){
  await db.property.deleteMany({where:{tenantId:id}});await db.builderProject.deleteMany({where:{tenantId:id}});await db.workspaceItem.deleteMany({where:{tenantId:id}});
  await db.productSpecificationDefinition.deleteMany({where:{tenantId:id}});await db.tenant.delete({where:{id}});
 }
 for(const fixture of await db.tenant.findMany({where:{name:"Isolated price amount check"},select:{id:true,users:{select:{fullName:true,email:true}}}})){
  assert(fixture.users.every(user=>user.fullName==="Price test builder"&&user.email?.endsWith("@example.invalid")));await cleanup(fixture.id);
 }
 const tenant=await db.tenant.create({data:{name:"Isolated price amount check"}}),old=env.PUBLIC_TENANT_ID;env.PUBLIC_TENANT_ID=tenant.id;
 try{
  const user=await db.user.create({data:{tenantId:tenant.id,fullName:"Price test builder",role:"BUILDER",passwordHash:"disabled",email:randomUUID()+"@example.invalid",emailVerifiedAt:new Date()}});
  const profile=await db.domainProfile.create({data:{userId:user.id,role:"BUILDER",verification:"VERIFIED",builderProfile:{create:{}}}});
  const session=await sessionService.issue({userId:user.id,tenantId:tenant.id,role:"BUILDER",passwordHash:"disabled"}),cookie=env.SESSION_COOKIE_NAME+"="+session.token;
  const http=request(app),body={title:"Price amount test",data:{price:15000000,maxPrice:25000000,priceMode:"RANGE",currency:"INR",priceAmount:999,priceUnit:"UNIT",priceDisplay:"incorrect client label"}};
  const created=await http.post("/api/v1/workspace/properties").set("Cookie",cookie).set("Origin",env.allowedOrigins[0]!).send(body);
  assert.equal(created.status,201,JSON.stringify(created.body.error));
  const property=await db.workspaceItem.findUniqueOrThrow({where:{id:created.body.data.id}}),data=property.data as Record<string,unknown>;
  assert.equal(data.price,15000000);assert.equal(data.priceAmount,1.5);assert.equal(data.priceUnit,"CRORE");assert.equal(data.priceDisplay,"₹1.5 Cr");assert.equal(data.maxPriceDisplay,"₹2.5 Cr");assert.equal(property.searchPrice?.toNumber(),15000000);
  const parent=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection:"BUILDER_PROJECTS",title:"Project price amount",status:"DRAFT",data:{}}});
  await db.builderProject.create({data:{id:parent.id,tenantId:tenant.id,builderProfileId:profile.id,name:parent.title,reference:"PRICE-"+parent.id,slug:parent.id,...projectStates("DRAFT")}});
  const saved=await http.patch("/api/v1/builder-projects/"+parent.id).set("Cookie",cookie).set("Origin",env.allowedOrigins[0]!).send({revision:0,fields:{startingPrice:15000000,maximumPrice:25000000,currency:"INR"}});
  assert.equal(saved.status,200,JSON.stringify(saved.body.error));
  const row=await db.workspaceItem.findUniqueOrThrow({where:{id:parent.id}}),prices=row.data as Record<string,unknown>;
  assert.equal(prices.startingPriceAmount,1.5);assert.equal(prices.startingPriceUnit,"CRORE");assert.equal(prices.startingPriceDisplay,"₹1.5 Cr");assert.equal(prices.maximumPriceDisplay,"₹2.5 Cr");
  const numeric=await db.builderProject.findUniqueOrThrow({where:{id:parent.id}});assert.equal(numeric.startingPrice?.toNumber(),15000000);assert.equal(numeric.maximumPrice?.toNumber(),25000000);
 }finally{
  env.PUBLIC_TENANT_ID=old;
  await cleanup(tenant.id);
 }
});
