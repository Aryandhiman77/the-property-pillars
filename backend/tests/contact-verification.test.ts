import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import request from "supertest";
import {roleSections, type ProfileRole} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma} from "../src/database/prisma.js";
import {completion} from "../src/profiles/profile.js";
import {sessionService} from "../src/services/session.service.js";

test("all marketplace profiles count verified contacts and a saved address", () => {
  const contact = {fullName:"A Buyer", email:"buyer@example.invalid", phone:"+919876543210"};
  for (const role of Object.keys(roleSections) as ProfileRole[]) {
    const initial = completion(role, {}, contact);
    const saved = completion(role, {}, {...contact,emailVerifiedAt:new Date(),phoneVerifiedAt:new Date()}, [], true);
    const missing = initial.incompleteSections.flatMap(s => s.missing);
    for (const field of ["Verified mobile number","Verified email address","My addresses"]) assert(missing.includes(field),role);
    assert(saved.percentage > initial.percentage, role);
    if (role === "BUYER") assert.equal(saved.percentage,100);
  }
});

test("enquiries, hiring, completion and listings enforce their own contact rules", {skip:process.env.RUN_CONTACT_CHECK!=="1"}, async () => {
  assert.match(new URL(env.DATABASE_URL).pathname,/^\/tpp_test_/);
  env.SERVICE_OTP_SECRET = "local-test-only-otp-secret-000000000000000";
  const tenant = await prisma.tenant.create({data:{name:"Verification fixture"}});
  const http = request(app);
  async function account(role:"BUYER"|"BUILDER"|"OWNER") {
    const user = await prisma.user.create({data:{tenantId:tenant.id,role,fullName:"Example "+role,email:role+"@example.invalid",passwordHash:"disabled"}});
    const session = await sessionService.issue({userId:user.id,tenantId:tenant.id,role,passwordHash:"disabled"});
    return {id:user.id,cookie:env.SESSION_COOKIE_NAME+"="+session.token};
  }
  const buyer = await account("BUYER"), builder = await account("BUILDER"), owner = await account("OWNER");
  const post = (path:string, cookie:string, body:object) => http.post("/api/v1/"+path).set("Cookie",cookie).set("Origin",env.allowedOrigins[0]!).send(body);
  async function progress() {
    const result = await http.get("/api/v1/profiles/completion").set("Cookie",buyer.cookie).expect(200);
    return result.body.data.percentage;
  }
  const listing = await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"PROPERTIES",title:"Fixture property",status:"PUBLISHED",publicAt:new Date(),data:{}}});
  const enquiry = await post("workspace/propertyInquiries",buyer.cookie,{title:"Request a callback",data:{propertyId:listing.id,inquiryType:"CALLBACK",phone:"+919876543210",consentAccepted:true}});
  assert.equal(enquiry.status,201,JSON.stringify(enquiry.body));
  const hire = () => post("skilled-worker-services",buyer.cookie,{workerId:"missing-fixture-worker",idempotencyKey:randomUUID(),mode:"NORMAL",workType:"Painting",description:"Paint one room in the house",contactName:"Example buyer",contactPhone:"+919876543210",destinationAddress:"12 Example Street",city:"Ambala",locality:"Central",destinationConfirmed:true,shareAddressConsent:true});
  assert.equal((await hire()).body.error.code,"VERIFIED_PHONE_REQUIRED");
  assert.equal(await progress(),25);
  await prisma.user.update({where:{id:buyer.id},data:{phone:"+919876543210",phoneVerifiedAt:new Date()}});
  assert.equal(await progress(),50);
  assert.equal((await hire()).body.error.code,"VERIFIED_EMAIL_REQUIRED");
  await prisma.user.update({where:{id:buyer.id},data:{emailVerifiedAt:new Date()}});
  assert.equal(await progress(),75);
  assert.equal((await hire()).body.error.code,"WORKER_UNAVAILABLE");
  const address = await prisma.userAddress.create({data:{tenantId:tenant.id,userId:buyer.id,name:"Home",mobile:"+919876543210",addressLine1:"12 Example Street",city:"Ambala",countryCode:"IN",latitude:30.38,longitude:76.78}});
  assert.equal(await progress(),100);
  await prisma.userAddress.delete({where:{id:address.id}});
  assert.equal(await progress(),75);
  await prisma.user.update({where:{id:owner.id},data:{emailVerifiedAt:new Date()}});
  assert.equal((await post("workspace/properties",owner.cookie,{title:"Example property",data:{}})).body.error.code,"VERIFIED_PHONE_REQUIRED");
  const project = () => post("builder-projects",builder.cookie,{name:"Example development"});
  assert.equal((await project()).body.error.code,"VERIFIED_PHONE_REQUIRED");
  await prisma.user.update({where:{id:builder.id},data:{phone:"+919876543211",phoneVerifiedAt:new Date()}});
  const created = await project();
  assert([200,201].includes(created.status),JSON.stringify(created.body));
});
