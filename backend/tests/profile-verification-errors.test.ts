import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {parseEnv} from "node:util";
import {test} from "node:test";

test("profile verification reports duplicate contacts before delivery and keeps race checks",{skip:process.env.RUN_PROFILE_VERIFICATION_CHECKS!=="1"},async t=>{
  // Explicitly opt in against a disposable local database; never send an email/SMS.
  if(!process.env.DATABASE_URL)for(const [key,value] of Object.entries(parseEnv(readFileSync(new URL("../../.env",import.meta.url),"utf8"))))process.env[key]??=value;
  const {env}=await import("../src/config/env.js");
  assert.notEqual(env.NODE_ENV,"production");assert(["127.0.0.1","localhost"].includes(new URL(env.DATABASE_URL).hostname));
  const {prisma:db}=await import("../src/database/prisma.js");
  const {app}=await import("../src/app.js"),{sessionService}=await import("../src/services/session.service.js");
  const {default:request}=await import("supertest");
  const tenantId="verification-test-"+randomUUID(),original={mode:env.NODE_ENV,tenant:env.PUBLIC_TENANT_ID};
  env.NODE_ENV="test";env.PUBLIC_TENANT_ID=tenantId;
  await db.tenant.create({data:{id:tenantId,name:"Verification error integration fixture"}});
  t.after(async()=>{env.NODE_ENV=original.mode;env.PUBLIC_TENANT_ID=original.tenant;try{await db.tenant.deleteMany({where:{id:tenantId,name:"Verification error integration fixture"}});}finally{await db.$disconnect();}});
  const candidates=Array.from({length:100},(_,i)=>"+120255501"+String(i).padStart(2,"0"));
  const used=new Set((await db.user.findMany({where:{phone:{in:candidates}},select:{phone:true}})).map(u=>u.phone));
  const available=candidates.filter(phone=>!used.has(phone));assert(available.length>=3);
  const [ownerPhone,currentPhone,newPhone]=available;
  const ownerEmail="owner-"+randomUUID()+"@example.invalid",currentEmail="current-"+randomUUID()+"@example.invalid";
  const owner=await db.user.create({data:{tenantId,role:"BUYER",fullName:"Duplicate contact owner",phone:ownerPhone,email:ownerEmail,phoneVerifiedAt:new Date(),emailVerifiedAt:new Date(),passwordHash:"isolated-verification-fixture"}});
  const current=await db.user.create({data:{tenantId,role:"BUYER",fullName:"Verification current user",phone:currentPhone,email:currentEmail,phoneVerifiedAt:new Date(),passwordHash:"isolated-verification-fixture"}});
  assert(current.passwordHash);
  const issued=await sessionService.issue({tenantId,userId:current.id,role:current.role,passwordHash:current.passwordHash});
  const cookie=env.SESSION_COOKIE_NAME+"="+issued.token;
  const post=(path:string,body:Record<string,unknown>)=>request(app).post("/api/v1"+path).set("Cookie",cookie).send(body);
  await t.test("duplicate profile phone returns an inline 409 before creating an OTP",async()=>{
    const result=await post("/auth/mobile/start",{profile:true,phone:ownerPhone}).expect(409);
    assert.equal(result.body.error.code,"PHONE_IN_USE");assert.match(result.body.error.details.phone[0],/already linked/);
    assert.equal(await db.mobileChallenge.count({where:{tenantId}}),0);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:current.id}})).phone,currentPhone);
  });
  await t.test("duplicate email returns an inline 409 without changing the email or sending a code",async()=>{
    const result=await post("/account/email/code",{email:ownerEmail}).expect(409);
    assert.equal(result.body.error.code,"EMAIL_IN_USE");assert.match(result.body.error.details.email[0],/already linked/);
    const fresh=await db.user.findUniqueOrThrow({where:{id:current.id}});assert.equal(fresh.email,currentEmail);assert.equal(fresh.emailVerificationCodeHash,null);
  });
  await t.test("own phone is not treated as a duplicate",async()=>{await post("/auth/mobile/start",{profile:true,phone:currentPhone}).expect(200);});
  await t.test("a phone claimed after code delivery still returns a field-specific conflict at verification",async()=>{
    const start=await post("/auth/mobile/start",{profile:true,phone:newPhone}).expect(200);
    const browserCookie=(start.headers["set-cookie"] as unknown as string[]).find(value=>value.startsWith("tpp_mobile_challenge="))!.split(";")[0];
    await db.user.create({data:{tenantId,role:"BUYER",fullName:"Verification race owner",phone:newPhone,passwordHash:"isolated-verification-fixture"}});
    const result=await request(app).post("/api/v1/auth/mobile/verify").set("Cookie",cookie+"; "+browserCookie)
      .send({challengeId:start.body.data.challengeId,code:start.body.data.developmentCode}).expect(409);
    assert.equal(result.body.error.code,"PHONE_IN_USE");assert.match(result.body.error.details.phone[0],/already linked/);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:current.id}})).phone,currentPhone);
    assert.equal((await db.mobileChallenge.findUniqueOrThrow({where:{id:start.body.data.challengeId}})).consumedAt,null);
  });
  await t.test("existing users can still sign in with their registered phone",async()=>{
    const start=await request(app).post("/api/v1/auth/mobile/start").send({phone:ownerPhone}).expect(200);
    const browserCookie=(start.headers["set-cookie"] as unknown as string[]).find(value=>value.startsWith("tpp_mobile_challenge="))!.split(";")[0];
    const verified=await request(app).post("/api/v1/auth/mobile/verify").set("Cookie",browserCookie)
      .send({challengeId:start.body.data.challengeId,code:start.body.data.developmentCode}).expect(200);
    assert.deepEqual(verified.body.data,{role:owner.role,name:owner.fullName});
  });
  await t.test("the user's own email can still receive and verify a code",async()=>{
    const sent=await post("/account/email/code",{email:currentEmail}).expect(200);
    assert.match(sent.body.data.developmentCode,/^\d{6}$/);
    await post("/account/email/verify",{code:sent.body.data.developmentCode}).expect(200);
    assert((await db.user.findUniqueOrThrow({where:{id:current.id}})).emailVerifiedAt);
  });
});
