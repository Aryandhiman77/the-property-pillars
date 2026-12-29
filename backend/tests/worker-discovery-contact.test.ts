import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import request from "supertest";
import type {AppRole} from "../src/types/auth.js";

test("worker discovery and unified contact privacy, idempotency and lifecycle",{timeout:180000,skip:process.env.RUN_WORKER_DISCOVERY_CHECK!=="1"},async t=>{
 const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{env}=await import("../src/config/env.js"),{sessionService}=await import("../src/services/session.service.js"),{publicWorkerArea}=await import("../src/skilled-services/discovery.js"),{deliverServiceEvents}=await import("../src/skilled-services/delivery.js"),{closeServiceRedis}=await import("../src/skilled-services/runtime.js");
 const url=new URL(env.DATABASE_URL);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"55433");
 const tenant=await db.tenant.create({data:{id:"worker-discovery-test-"+randomUUID(),name:"Isolated worker discovery tests"}}),previousTenant=env.PUBLIC_TENANT_ID;
 env.PUBLIC_TENANT_ID=tenant.id;
 type Actor={id:string;cookie:string;role:AppRole};let phoneIndex=20;
 async function actor(role:AppRole):Promise<Actor>{
  const user=await db.user.create({data:{tenantId:tenant.id,role,fullName:"Discovery fixture "+role,passwordHash:"isolated-discovery-test",phone:"+120255501"+String(phoneIndex++).padStart(2,"0"),email:"worker-discovery-"+randomUUID()+"@example.invalid"}});
  const issued=await sessionService.issue({tenantId:tenant.id,userId:user.id,role,passwordHash:user.passwordHash!});return {id:user.id,role,cookie:env.SESSION_COOKIE_NAME+"="+issued.token};
 }
 const prefix="/api/v1/skilled-worker-services",origin=env.allowedOrigins[0]!;
 const post=(who:Actor,path:string,body:Record<string,unknown>={})=>request(app).post(prefix+path).set("Cookie",who.cookie).set("Origin",origin).send(body);
 const get=(who:Actor,path:string)=>request(app).get(prefix+path).set("Cookie",who.cookie);
 try{
  const customer=await actor("BUYER"),other=await actor("OWNER"),worker=await actor("BLUE_COLLAR_WORKER"),admin=await actor("ADMIN");
  const area=publicWorkerArea("Chandigarh","IN")!;assert.ok(area);
  await db.domainProfile.create({data:{userId:worker.id,role:"BLUE_COLLAR_WORKER",verification:"VERIFIED",googleMapsUrl:"https://www.google.com/maps?q=30.7333156,76.7794179",workerProfile:{create:{travel:true,workerAddress:"Private permanent address",latitude:30.7333156,longitude:76.7794179,rate:500,currency:"INR",rateType:"Hourly",yearsExperience:4}}}});
  const listing=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:worker.id,collection:"WORKER_PROFILES",title:"Discovery fixture worker",description:"Household woodwork and furniture repairs.",status:"AVAILABLE",publicAt:new Date(),data:{trade:"Carpenter",city:"Chandigarh",countryCode:"IN",publicLatitude:area.latitude,publicLongitude:area.longitude,dailyRate:500,currency:"INR",rateType:"Hourly",publicContactConsent:true,workerAddress:"Private permanent address"}}});
  const input=(source="HIRE")=>({workerId:worker.id,source,idempotencyKey:randomUUID(),request:{mode:"NORMAL",workType:"Repair wooden door",description:"Repair the hinges and fit a replacement wooden door.",contactName:"Discovery fixture customer",contactPhone:"+12025550120",city:"Chandigarh",locality:"Sector 17",destinationAddress:"Private customer destination 12",destinationConfirmed:true,shareAddressConsent:true,destinationSource:"MANUAL"}});
  let serviceId="";
  await t.test("discovery filters, real service area distance and no private GPS/phone",async()=>{
   const response=await request(app).get("/api/v1/public/workers/search").query({trade:"Carpenter",nearCity:"Chandigarh",nearCountry:"IN",radius:5,rating:0,experience:3,travel:1,sort:"price-low",currency:"INR",rateBasis:"Hourly"}).expect(200);
   const result=response.body.data;assert.equal(result.total,1);assert.equal(result.items[0].id,listing.id);assert.equal(result.items[0].data.approximateDistanceKm,0);
   const json=JSON.stringify(result);assert.doesNotMatch(json,/30\.7333156|76\.7794179|Private permanent|12025550122|googleMapsUrl|workerAddress/);
   assert.equal(result.items[0].data.hasPhone,true);assert.ok(result.items[0].data.contactPhoneMasked.includes("*"));
   assert.equal((await request(app).get("/api/v1/public/workers/search?trade=Plumber").expect(200)).body.data.total,0);
   assert.equal((await request(app).get("/api/v1/public/workers/search?minPrice=900").expect(200)).body.data.total,0);
   const profile=(await request(app).get("/api/v1/public/listing-profiles/"+worker.id).expect(200)).body.data;assert.doesNotMatch(JSON.stringify(profile),/30\.7333156|76\.7794179|Private permanent/);
  });
  await t.test("confirmation, role authorization and instant GPS are enforced on server",async()=>{
   await post(customer,"/contact",{workerId:worker.id,source:"CALL",idempotencyKey:randomUUID()}).expect(422);
   assert.equal(await db.skilledWorkerService.count({where:{tenantId:tenant.id}}),0);
   for(const who of [worker,admin])await post(who,"/contact",input()).expect(403);
   const body=input();body.request.mode="INSTANT";await post(customer,"/contact",body).expect(422);
   await request(app).post(prefix+"/contact").set("Origin",origin).send(input()).expect(401);
  });
  await t.test("Show, Call, Hire and concurrent new service texts share one enquiry and one initial delivery",async()=>{
   const first=await post(customer,"/contact",input("SHOW_NUMBER")).expect(200);serviceId=first.body.data.service.id;assert.equal(first.body.data.phone,"+12025550122");
   const repeat=()=>post(customer,"/contact",{workerId:worker.id,source:"CALL",idempotencyKey:randomUUID()});
   const responses=await Promise.all([repeat(),repeat(),post(customer,"/contact",input()),post(customer,"/contact",{...input(),request:{...input().request,workType:"A different new work description"}})]);
   for(const response of responses){assert.equal(response.status,200);assert.equal(response.body.data.service.id,serviceId);}
   assert.equal(await db.skilledWorkerService.count({where:{tenantId:tenant.id}}),1);
   assert.equal(await db.skilledServiceDelivery.count({where:{serviceId}}),1);
   const detail=(await get(customer,"/"+serviceId).expect(200)).body.data;assert.equal(detail.interactions.length,5);assert.deepEqual(new Set(detail.interactions.map((event:{source:string})=>event.source)),new Set(["SHOW_NUMBER","CALL","HIRE"]));
   const states=(await get(customer,"/worker-states?workers="+worker.id).expect(200)).body.data.items;assert.equal(states[0].status,"PENDING");assert.equal((await get(other,"/worker-states?workers="+worker.id).expect(200)).body.data.items.length,0);
   const pending=(await get(worker,"/"+serviceId).expect(200)).body.data;assert.equal(pending.destination,undefined);assert.doesNotMatch(JSON.stringify(pending),/Private customer destination|12025550120/);
   const notifications=(await request(app).get("/api/v1/workspace/notifications?unread=1").set("Cookie",worker.cookie).expect(200)).body.data.entries;assert.equal(notifications.filter((notice:{serviceId?:string})=>notice.serviceId===serviceId).length,1);
   let sent=0;const smtp={from:"test@example.invalid",transport:{sendMail:async()=>{sent++;return {messageId:"isolated-test"};}}};await deliverServiceEvents(smtp as never,serviceId);await deliverServiceEvents(smtp as never,serviceId);assert.equal(sent,1);
  });
  await t.test("consented latest location is private, clearable and never overwrites address",async()=>{
   const fix={latitude:30.73,longitude:76.78,accuracy:8,speed:null,heading:null,deviceAt:Date.now(),sequence:1};
   await request(app).put(prefix+"/private-location").set("Cookie",customer.cookie).set("Origin",origin).send({...fix,consent:true}).expect(200);
   assert.equal((await get(customer,"/private-location").expect(200)).body.data.accuracy,8);assert.equal((await get(other,"/private-location").expect(200)).body.data,null);
   await request(app).put(prefix+"/private-location").set("Cookie",customer.cookie).set("Origin",origin).send({...fix,accuracy:200,consent:true}).expect(422);
   const user=await db.user.findUniqueOrThrow({where:{id:customer.id}});assert.equal(user.profileLocation,null);
   await request(app).delete(prefix+"/private-location").set("Cookie",customer.cookie).set("Origin",origin).expect(200);assert.equal((await get(customer,"/private-location").expect(200)).body.data,null);
  });
  await t.test("normal acceptance retains busy/OTP protection and terminal requests require an explicit fresh action",async()=>{
   await post(worker,"/"+serviceId+"/accept",{consent:false}).expect(200);
   const state=(await get(customer,"/worker-states?workers="+worker.id).expect(200)).body.data.items[0];assert.equal(state.status,"ACCEPTED");assert.equal(state.trackingAvailable,false);
   const otp=(await get(customer,"/"+serviceId+"/completion-otp").expect(200)).body.data.code;
   await post(worker,"/"+serviceId+"/complete",{code:otp}).expect(200);
   await post(customer,"/"+serviceId+"/cancel",{reason:"Cannot cancel completed work"}).expect(409);
   const next=(await post(customer,"/contact",input()).expect(200)).body.data.service;assert.notEqual(next.id,serviceId);assert.equal(next.status,"PENDING");
   assert.equal((await get(customer,"/"+serviceId).expect(200)).body.data.status,"COMPLETED");
  });
  await t.test("saved buyer location cannot bypass address selection and explicit work confirmation",async()=>{
   const buyer=await actor("BUYER"),action={workerId:worker.id,source:"HIRE",idempotencyKey:randomUUID(),useProfile:true};
   await post(buyer,"/contact",action).expect(422);
   await db.user.update({where:{id:buyer.id},data:{phoneVerifiedAt:new Date()}});
   await post(buyer,"/contact",{...action,idempotencyKey:randomUUID()}).expect(422);
   const fix={latitude:30.73,longitude:76.78,accuracy:8,speed:null,heading:null,deviceAt:Date.now(),sequence:1};
   await request(app).put(prefix+"/private-location").set("Cookie",buyer.cookie).set("Origin",origin).send({...fix,consent:true,address:"12, Example Street, Chandigarh",city:"Chandigarh",locality:"Sector 17"}).expect(200);
   await request(app).patch(prefix+"/private-location").set("Cookie",buyer.cookie).set("Origin",origin).send({address:"14, Edited Street, Chandigarh",city:"Chandigarh",locality:"Sector 17"}).expect(200);
   await post(buyer,"/contact",{...action,idempotencyKey:randomUUID()}).expect(422);
   assert.equal(await db.skilledWorkerService.count({where:{tenantId:tenant.id,requesterId:buyer.id}}),0);
   const account=await db.user.findUniqueOrThrow({where:{id:buyer.id}});
   const address=(await request(app).post("/api/v1/account/addresses").set("Cookie",buyer.cookie).set("Origin",origin).send({name:account.fullName,mobile:account.phone,addressLine1:"14, Edited Street",addressLine2:"Sector 17",city:"Chandigarh",state:"Chandigarh",countryCode:"IN",postalCode:"160017",latitude:fix.latitude,longitude:fix.longitude,source:"MANUAL",pinConfirmed:true}).expect(201)).body.data;
   const first=(await post(buyer,"/contact",{...action,useProfile:false,idempotencyKey:randomUUID(),request:{...input().request,addressId:address.id,addressUpdatedAt:address.updatedAt}}).expect(200)).body.data.service;
   assert.equal(first.mode,"NORMAL");assert.equal(first.status,"PENDING");
   const stored=await db.skilledWorkerService.findUniqueOrThrow({where:{id:first.id}});assert(stored.destinationAddress.includes("14, Edited Street"));assert.equal(stored.contactName,"Discovery fixture BUYER");
   const repeated=(await post(buyer,"/contact",{...action,source:"CALL",idempotencyKey:randomUUID()}).expect(200)).body.data;assert.equal(repeated.service.id,first.id);assert(repeated.phone);
   await post(worker,"/contact",{...action,idempotencyKey:randomUUID()}).expect(403);
   assert.equal((await db.user.findUniqueOrThrow({where:{id:buyer.id}})).profileLocation,null);
  });
  await t.test("removed buyer steps no longer block profile completion or personal edits",async()=>{
   const buyer=await actor("BUYER");
   const profile=(await request(app).get("/api/v1/profiles/me").set("Cookie",buyer.cookie).expect(200)).body.data;
   assert(!profile.completion.sections.some((section:{key:string})=>["Budget","Preferred locations","Property preferences","Alerts"].includes(section.key)));
   await db.buyerProfile.update({where:{profileId:profile.id},data:{budgetMin:100,budgetMax:10}});
   await request(app).patch("/api/v1/profiles/me/BUYER").set("Cookie",buyer.cookie).set("Origin",origin).send({revision:profile.revision,section:"Personal",values:{preferredLanguage:"en"}}).expect(200);
   await request(app).patch("/api/v1/profiles/me/BUYER").set("Cookie",buyer.cookie).set("Origin",origin).send({revision:profile.revision+1,section:"Budget",values:{budgetMax:100}}).expect(422);
  });
 }finally{
  env.PUBLIC_TENANT_ID=previousTenant;await db.advertiserReview.deleteMany({where:{tenantId:tenant.id}});await db.skilledServiceDelivery.deleteMany({where:{service:{tenantId:tenant.id}}});await db.skilledServiceTracking.deleteMany({where:{service:{tenantId:tenant.id}}});await db.skilledWorkerService.deleteMany({where:{tenantId:tenant.id}});await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});await db.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});await db.tenant.delete({where:{id:tenant.id}});await closeServiceRedis();await db.$disconnect();
 }
});
