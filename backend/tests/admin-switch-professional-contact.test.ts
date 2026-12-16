import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import request from "supertest";
import {app} from "../src/app.js";
import {prisma as db} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {hashPassword} from "../src/utils/password.js";
import {sessionService} from "../src/services/session.service.js";
import {professionalCardData} from "../src/profiles/professional-cards.js";

test("live switcher requires fresh administrator proof and only impersonates explicit accounts",{skip:process.env.RUN_LIVE_SWITCH_CHECK!=="1"},async()=>{
 assert(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await db.tenant.create({data:{name:"Isolated live account switch check"}}),previous={tenant:env.PUBLIC_TENANT_ID,enabled:env.ADMIN_ACCOUNT_SWITCH_ENABLED,accounts:env.ADMIN_ACCOUNT_SWITCH_ACCOUNTS};
 env.PUBLIC_TENANT_ID=tenant.id;env.ADMIN_ACCOUNT_SWITCH_ENABLED=true;
 try{
  const password="Fixture-password-"+randomUUID(),hash=await hashPassword(password);
  const admin=await db.user.create({data:{tenantId:tenant.id,role:"ADMIN",fullName:"Admin fixture",email:randomUUID()+"@example.invalid",passwordHash:hash}});
  const buyer=await db.user.create({data:{tenantId:tenant.id,role:"BUYER",fullName:"Allowed buyer fixture",email:randomUUID()+"@example.invalid"}});
  const outsider=await db.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Unlisted fixture",email:randomUUID()+"@example.invalid"}});
  env.ADMIN_ACCOUNT_SWITCH_ACCOUNTS=JSON.stringify([{email:buyer.email,role:"BUYER"}]);
  const path="/api/v1/admin/account-switch",origin=env.allowedOrigins[0]!;
  await request(app).get(path+"/accounts").expect(401);
  await request(app).post(path+"/select").set("Origin",origin).send({accountId:buyer.id}).expect(401);
  await request(app).post(path+"/unlock").set("Origin",origin).send({identifier:admin.email,password:"wrong"}).expect(401);
  const unlocked=await request(app).post(path+"/unlock").set("Origin",origin).send({identifier:admin.email,password}).expect(200);
  assert.deepEqual(new Set(unlocked.body.data.accounts.map((row:{id:string})=>row.id)),new Set([admin.id,buyer.id]));
  const cookies=unlocked.headers["set-cookie"] as unknown as string[],grant=cookies.find(value=>value.startsWith("tpp_admin_switch="))!.split(";")[0],browser=cookies.find(value=>value.startsWith(env.SESSION_COOKIE_NAME+"="))!.split(";")[0];
  assert(grant.includes("="));assert.notEqual(grant.split("=")[1],browser.split("=")[1]);
  await request(app).post(path+"/select").set("Origin",origin).set("Cookie",[grant,browser]).send({accountId:outsider.id}).expect(403);
  const selected=await request(app).post(path+"/select").set("Origin",origin).set("Cookie",[grant,browser]).send({accountId:buyer.id});assert.equal(selected.status,200,JSON.stringify(selected.body.error));
  assert.equal(selected.body.data.role,"BUYER");
  const next=(selected.headers["set-cookie"] as unknown as string[]).find(value=>value.startsWith(env.SESSION_COOKIE_NAME+"="))!.split(";")[0];
  const returned=await request(app).post(path+"/select").set("Origin",origin).set("Cookie",[grant,next]).send({accountId:admin.id}).expect(200);assert.equal(returned.body.data.role,"ADMIN");
  const token=grant.slice(grant.indexOf("=")+1),context=await sessionService.resolve(decodeURIComponent(token));assert(context);
  const grantSession=await db.session.findUniqueOrThrow({where:{id:context.sessionId}});assert(grantSession.expiresAt.getTime()-Date.now()<=20*60*1000);
  await db.session.update({where:{id:context.sessionId},data:{createdAt:new Date(Date.now()-21*60*1000)}});
  await request(app).get(path+"/accounts").set("Cookie",grant).expect(401);
  const second=await request(app).post(path+"/unlock").set("Origin",origin).send({identifier:admin.email,password}).expect(200);
  const secondCookies=(second.headers["set-cookie"] as unknown as string[]).map(value=>value.split(";")[0]);
  await request(app).post("/api/v1/auth/logout").set("Origin",origin).set("Cookie",secondCookies).expect(200);
  await request(app).get(path+"/accounts").set("Cookie",secondCookies).expect(401);
  env.ADMIN_ACCOUNT_SWITCH_ENABLED=false;await request(app).post(path+"/unlock").set("Origin",origin).send({identifier:admin.email,password}).expect(404);
 }finally{env.PUBLIC_TENANT_ID=previous.tenant;env.ADMIN_ACCOUNT_SWITCH_ENABLED=previous.enabled;env.ADMIN_ACCOUNT_SWITCH_ACCOUNTS=previous.accounts;await db.tenant.delete({where:{id:tenant.id}});}
});

test("published professional contact stays masked publicly and creates one enquiry after verification",{skip:process.env.RUN_LIVE_SWITCH_CHECK!=="1"},async()=>{
 const tenant=await db.tenant.create({data:{name:"Isolated professional mobile reveal"}}),previous=env.PUBLIC_TENANT_ID;env.PUBLIC_TENANT_ID=tenant.id;
 try{
  const suffix=String(Date.now()).slice(-7),phone="+1202"+suffix;
  const professional=await db.user.create({data:{tenantId:tenant.id,role:"PROFESSIONAL",fullName:"Professional fixture",phone,passwordHash:"fixture"}});
  const buyer=await db.user.create({data:{tenantId:tenant.id,role:"BUYER",fullName:"Buyer fixture",phone:"+1203"+suffix,phoneVerifiedAt:new Date(),passwordHash:"fixture"}});
  await db.domainProfile.create({data:{userId:professional.id,role:"PROFESSIONAL",verification:"NOT_SUBMITTED",professionalProfile:{create:{practiceName:"Fixture practice"}}}});
  const listing=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:professional.id,collection:"SERVICE_PROFILES",status:"PUBLISHED",publicAt:new Date(),title:"Fixture architect",data:{serviceType:"Architect"}}});
  const path="/api/v1/public/contact-reveals/professionals/"+listing.id,origin=env.allowedOrigins[0]!;
  await request(app).post(path).set("Origin",origin).send({}).expect(401);
  assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id,collection:"SERVICE_INQUIRIES"}}),0);
  const issue=await sessionService.issue({tenantId:tenant.id,userId:buyer.id,role:"BUYER",passwordHash:"fixture"}),cookie=env.SESSION_COOKIE_NAME+"="+issue.token;
  const body={message:"Please advise on our building design.",consentAccepted:true};
  const result=await request(app).post(path).set("Origin",origin).set("Cookie",cookie).send(body).expect(200);assert.equal(result.body.data.phone,phone);
  await request(app).post(path).set("Origin",origin).set("Cookie",cookie).send(body).expect(200);
  const enquiries=await db.workspaceItem.findMany({where:{tenantId:tenant.id,collection:"SERVICE_INQUIRIES"},include:{enquiryEmail:true,events:true}});
  assert.equal(enquiries.length,1);assert.equal(enquiries[0]!.targetUserId,professional.id);assert.equal((enquiries[0]!.data as {phone:string}).phone,buyer.phone);assert.match((enquiries[0]!.data as {message:string}).message,/Buyer fixture viewed your mobile number/);assert(enquiries[0]!.enquiryEmail);assert.equal(enquiries[0]!.events[0]!.action,"CONTACT_VIEWED");
  const data=professionalCardData({verification:"NOT_SUBMITTED",user:{fullName:professional.fullName,profileLogoUrl:null,phone},professionalProfile:null,choices:[]});assert(data.hasPhone);assert(data.contactPhoneMasked);assert(!data.contactPhoneMasked.includes(phone));
  await db.workspaceItem.update({where:{id:listing.id},data:{data:{publicContactConsent:false}}});await request(app).post(path).set("Origin",origin).set("Cookie",cookie).send({}).expect(404);
 }finally{env.PUBLIC_TENANT_ID=previous;await db.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});await db.tenant.delete({where:{id:tenant.id}});}
});
