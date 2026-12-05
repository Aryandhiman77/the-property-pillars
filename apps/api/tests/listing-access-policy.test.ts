import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import request from "supertest";
import {app} from "../src/app.js";
import {env} from "../src/config/env.js";
import {prisma} from "../src/database/prisma.js";
import {sessionService} from "../src/services/session.service.js";
import {assertIndividualPropertyKind,assertPropertySubmissionPolicy,commercialProjectUnit} from "../src/properties/listing-policy.js";
import {postingBalance,recordPropertyPost} from "../src/billing/listing-plans.js";
import {setup} from "../src/projects/service.js";

test("individual property forms cannot accept project payloads",()=>{
  for(const role of ["BUYER","OWNER","DEALER","BUILDER"]){
    assert.throws(()=>assertIndividualPropertyKind({listingKind:"Project",listedByRole:role}),/individual properties only/);
    assert.doesNotThrow(()=>assertIndividualPropertyKind({listingKind:"Individual property",listedByRole:role}));
  }
  assert.equal(commercialProjectUnit({propertyCategory:"COMMERCIAL",projectOrSociety:"Office Plaza"}),true);
  assert.equal(commercialProjectUnit({propertyCategory:"COMMERCIAL"}),false);
  assert.equal(commercialProjectUnit({propertyCategory:"RESIDENTIAL",projectOrSociety:"Homes"}),false);
});

test("project roles, dealer RERA and paid credits, and company/project registration are enforced",{skip:process.env.RUN_LISTING_POLICY_CHECK!=="1"},async()=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await prisma.tenant.create({data:{name:"Temporary listing permission checks"}});
  try{
    const users=new Map<string,string>(),cookies=new Map<string,string>();
    for(const role of ["BUYER","OWNER","DEALER","BUILDER"] as const){
      const user=await prisma.user.create({data:{tenantId:tenant.id,role,fullName:"Test "+role,passwordHash:"test-only"}});
      users.set(role,user.id);
      const session=await sessionService.issue({tenantId:tenant.id,userId:user.id,role,passwordHash:"test-only"});
      cookies.set(role,env.SESSION_COOKIE_NAME+"="+session.token);
    }
    for(const role of ["BUYER","OWNER","DEALER"])
      await request(app).post("/api/v1/builder-projects").set("Cookie",cookies.get(role)!).send({name:"Disallowed project"}).expect(403);
    const created=await request(app).post("/api/v1/builder-projects").set("Cookie",cookies.get("BUILDER")!).send({name:"Permitted project"}).expect(201);
    const id=created.body.data.id as string;
    await prisma.builderProject.update({where:{id},data:{regulatoryApplicable:false}});
    let check=await setup(prisma,id);
    assert.equal(check.sections.Regulatory,false);
    assert.equal(check.sections["Builder company registration"],false);
    await prisma.builderProfile.updateMany({where:{profile:{userId:users.get("BUILDER")}},data:{companyReference:"TEST-CIN-123"}});
    await prisma.builderProject.update({where:{id},data:{registrationNumber:"RERA-PROJECT-123",authority:"Test authority"}});
    check=await setup(prisma,id);assert.equal(check.sections.Regulatory,true);assert.equal(check.sections["Builder company registration"],true);
    const dealer=users.get("DEALER")!;
    const profile=await prisma.domainProfile.create({data:{userId:dealer,role:"DEALER",dealerProfile:{create:{}}}});
    const listing=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:dealer,collection:"PROPERTIES",status:"PENDING_REVIEW",title:"Commercial unit",data:{listingKind:"Individual property",propertyCategory:"COMMERCIAL",projectOrSociety:"Office Plaza"}}});
    await assert.rejects(()=>assertPropertySubmissionPolicy(prisma,listing),/RERA agent registration/);
    await assertPropertySubmissionPolicy(prisma,{...listing,status:"DRAFT"});
    await prisma.dealerProfile.update({where:{profileId:profile.id},data:{reraRegistered:true,reraNumber:"RERA-AGENT-123"}});
    await assertPropertySubmissionPolicy(prisma,listing);
    assert.equal((await postingBalance(tenant.id,dealer)).remaining,0);
    assert.equal((await postingBalance(tenant.id,users.get("OWNER")!)).freeRemaining,2);
    await assert.rejects(()=>prisma.$transaction(tx=>recordPropertyPost(tx,tenant.id,dealer,listing.id)),/posting plan/);
    const ledger={tenantId:tenant.id,userId:dealer};
    const order=await prisma.billingOrder.create({data:{...ledger,priceId:"test",planName:"Two dealer credits",postingCredits:2,status:"CAPTURED",entitlementType:"POSTING_CREDITS",entitlementDays:30,idempotencyKey:randomUUID(),requestHash:"test",receipt:randomUUID(),basePaise:10000,taxRateBps:0,taxPaise:0,totalPaise:10000,billingSnapshot:{},supplierSnapshot:{},termsAcceptedAt:new Date()}});
    await prisma.billingEntitlement.create({data:{...ledger,sourceOrderId:order.id,type:"POSTING_CREDITS",startsAt:new Date(Date.now()-1000),endsAt:new Date(Date.now()+86400000)}});
    for(let index=0;index<2;index++){
      const item=index?await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:dealer,collection:"PROPERTIES",status:"PENDING_REVIEW",title:"Another unit"}}):listing;
      for(let retry=0;retry<2;retry++)await prisma.$transaction(tx=>recordPropertyPost(tx,tenant.id,dealer,item.id));
    }
    assert.equal((await postingBalance(tenant.id,dealer)).remaining,0);
    assert.equal(await prisma.propertyPost.count({where:{tenantId:tenant.id}}),2);
    const extra=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:dealer,collection:"PROPERTIES",status:"PENDING_REVIEW",title:"Over quota"}});
    await assert.rejects(()=>prisma.$transaction(tx=>recordPropertyPost(tx,tenant.id,dealer,extra.id)),/posting plan/);
  }finally{
    await prisma.propertyPost.deleteMany({where:{tenantId:tenant.id}});
    await prisma.billingEntitlement.deleteMany({where:{tenantId:tenant.id}});
    await prisma.billingOrder.deleteMany({where:{tenantId:tenant.id}});
    await prisma.builderProject.deleteMany({where:{tenantId:tenant.id}});
    await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
    await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
    await prisma.session.deleteMany({where:{tenantId:tenant.id}});
    await prisma.user.deleteMany({where:{tenantId:tenant.id}});
    await prisma.tenant.delete({where:{id:tenant.id}});
  }
});
