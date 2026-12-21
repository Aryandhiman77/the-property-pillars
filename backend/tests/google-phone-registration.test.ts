import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma} from "../src/database/prisma.js";
import {completeGoogleSignIn,googleOnboardingDetails,readGoogleOnboarding,resolveGoogleProfile} from "../src/services/google-auth.service.js";

test("Google phone autofill rejects existing verified and pending mobiles before registration",{skip:process.env.RUN_GOOGLE_PHONE_CHECKS!=="1"},async t=>{
  assert(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await prisma.tenant.create({data:{name:"Google phone registration checks"}}),original={PUBLIC_TENANT_ID:env.PUBLIC_TENANT_ID,GOOGLE_OAUTH_READ_PHONE:env.GOOGLE_OAUTH_READ_PHONE};
  Object.assign(env,{PUBLIC_TENANT_ID:tenant.id,GOOGLE_OAUTH_READ_PHONE:true});
  t.after(async()=>{Object.assign(env,original);await prisma.tenant.delete({where:{id:tenant.id}});});
  const used="+12025550180",pending="+12025550181",free="+12025550182";
  await prisma.user.create({data:{tenantId:tenant.id,role:"BUYER",status:"ACTIVE",fullName:"Existing mobile",phone:used,phoneVerifiedAt:new Date()}});
  await prisma.user.create({data:{tenantId:tenant.id,role:"BUYER",status:"ACTIVE",fullName:"Pending mobile",pendingRegistrationPhone:pending}});
  const identity=(phone?:string)=>({sub:randomUUID(),name:"Google member",email:randomUUID()+"@example.invalid",email_verified:true as const,...(phone?{phone_number:phone,phone_number_verified:false}:{})});
  let peopleCalls=0;
  t.mock.method(globalThis,"fetch",async(url:unknown,options?:RequestInit)=>{
    assert.equal(String(url),"https://people.googleapis.com/v1/people/me?personFields=phoneNumbers&sources=READ_SOURCE_TYPE_PROFILE");
    assert.equal((options?.headers as Record<string,string>).Authorization,"Bearer fixture-access-token");peopleCalls++;
    return new Response(JSON.stringify({phoneNumbers:[{canonicalForm:"+12025550183"},{canonicalForm:free,metadata:{primary:true,verified:false}}]}),{status:200,headers:{"Content-Type":"application/json"}});
  });
  const googleIdentity=identity(),result=await resolveGoogleProfile(googleIdentity,{access_token:"fixture-access-token"},"/jobs?city=Ambala");
  assert(result.onboarding);assert.equal(peopleCalls,1);
  const details=await readGoogleOnboarding(result.onboarding);assert.equal(details.phone,free);assert.equal(details.phoneVerified,false);
  const cookie="tpp_google_onboarding="+result.onboarding;
  const shown=await request(app).get("/api/v1/auth/google/onboarding").set("Cookie",cookie).expect(200);
  assert.equal(shown.body.data.phone,free);assert.equal(shown.body.data.fieldErrors,undefined);
  await request(app).post("/api/v1/auth/google/phone/check").set("Origin","http://localhost:3000").send({phone:free}).expect(400);
  for(const phone of [used,pending]){
    const checked=await request(app).post("/api/v1/auth/google/phone/check").set("Origin","http://localhost:3000").set("Cookie",cookie).send({phone}).expect(409);
    assert.match(checked.body.error.details.phone[0],/already linked/);
    const denied=await request(app).post("/api/v1/auth/google/complete").set("Origin","http://localhost:3000").set("Cookie",cookie).send({phone,role:"BUYER",fullName:"Google member"}).expect(409);
    assert.equal(denied.body.error.code,"PHONE_IN_USE");assert.match(denied.body.error.details.phone[0],/already linked/);
    assert.equal(await prisma.user.count({where:{googleSubject:googleIdentity.sub}}),0);
    const autofilled=await resolveGoogleProfile(identity(phone),{},"/dashboard");assert(autofilled.onboarding);
    const initial=await googleOnboardingDetails(autofilled.onboarding);assert.equal(initial.phone,phone);assert.match(initial.fieldErrors?.phone??"",/already linked/);
  }
  const created=await completeGoogleSignIn(result.onboarding,{fullName:"Google member",role:"BUYER",phone:free});
  const stored=await prisma.user.findUniqueOrThrow({where:{id:created.session.context.userId}});assert.equal(stored.pendingRegistrationPhone,free);assert.equal(stored.phoneVerifiedAt,null);
  const same=await completeGoogleSignIn(result.onboarding,{fullName:"Google member",role:"BUYER",phone:free});assert.equal(same.session.context.userId,stored.id);
  const registration=await request(app).post("/api/v1/auth/register").set("Origin","http://localhost:3000").send({fullName:"Duplicate number",email:randomUUID()+"@example.invalid",password:"Fixture-only-password-2026",role:"BUYER",mobileCountry:"US",mobileNumber:"2025550181"}).expect(409);
  assert.equal(registration.body.error.details[0].path,"mobileNumber");
});
