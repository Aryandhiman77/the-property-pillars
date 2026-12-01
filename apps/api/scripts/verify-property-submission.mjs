/** Run against a local database only. Uses and removes a dedicated verification tenant. */
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {randomBytes,randomUUID} from "node:crypto";
import {mkdir,writeFile,unlink} from "node:fs/promises";
import {join} from "node:path";
import request from "supertest";
import sharp from "sharp";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {app} from "../src/app.ts";
import {sessionService} from "../src/services/session.service.ts";
import {uploadDirectory} from "../src/uploads/images.ts";
if(!["127.0.0.1","localhost"].includes(new URL(env.DATABASE_URL).hostname))throw Error("Use a local verification database.");
const tenant=await prisma.tenant.create({data:{name:"Post-property critical verification"}});
const filename=randomBytes(32).toString("hex")+".webp",file=join(uploadDirectory,filename);
const key=env.GEMINI_API_KEY;
try{
  const owner=await prisma.user.create({data:{tenantId:tenant.id,fullName:"Property verification",role:"OWNER",email:"property-"+tenant.id+"@example.test",emailVerifiedAt:new Date(),passwordHash:"verification-only"}});
  const admin=await prisma.user.create({data:{tenantId:tenant.id,fullName:"Verification administrator",role:"ADMIN",passwordHash:"verification-only"}});
  const session=await sessionService.issue({userId:owner.id,tenantId:tenant.id,role:"OWNER",passwordHash:"verification-only"});
  const adminSession=await sessionService.issue({userId:admin.id,tenantId:tenant.id,role:"ADMIN",passwordHash:"verification-only"});
  const cookie=env.SESSION_COOKIE_NAME+"="+session.token,adminCookie=env.SESSION_COOKIE_NAME+"="+adminSession.token;
  await mkdir(uploadDirectory,{recursive:true});
  await writeFile(file,await sharp({create:{width:20,height:20,channels:3,background:"#98aeaa"}}).webp().toBuffer());
  await writeFile(file+".json",JSON.stringify({tenantId:tenant.id,userId:owner.id,purpose:"properties:mediaUrls"}));
  const payload={requestId:randomUUID(),title:"Apartment in Mumbai",description:"A well maintained apartment close to shops, schools and public transport in Bandra.",status:"PENDING_REVIEW",data:{
    listingKind:"Individual property",listingIntent:"SALE",propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT",countryCode:"IN",state:"Maharashtra",city:"Mumbai",locality:"Bandra",postalCode:"400050",
    areaValue:900,areaUnit:"SQFT",bedrooms:0,constructionStatus:"READY_TO_MOVE",price:10000000,currency:"INR",reraApplicable:"NO",consentAccepted:true,wizardStep:17,mediaUrls:["/api/v1/uploads/"+filename]}};
  env.GEMINI_API_KEY=undefined;
  const result=await request(app).post("/api/v1/workspace/properties").set("Origin",env.allowedOrigins[0]).set("Cookie",cookie).send(payload);
  assert.equal(result.status,201,JSON.stringify(result.body));
  const id=result.body.data.id;
  assert.equal((await prisma.workspaceItem.findUniqueOrThrow({where:{id}})).status,"PENDING_REVIEW");
  assert.equal((await prisma.workspaceEvent.findFirstOrThrow({where:{itemId:id,action:"CREATED"}})).metadata.state,"AWAITING_ADMIN_REVIEW");
  const list=await request(app).get("/api/v1/workspace/property-review").set("Cookie",adminCookie);
  assert.equal(list.status,200,JSON.stringify(list.body));assert.ok(JSON.stringify(list.body).includes(id));
  const replay=await request(app).post("/api/v1/workspace/properties").set("Origin",env.allowedOrigins[0]).set("Cookie",cookie).send(payload);
  assert.equal(replay.body.data.id,id);assert.equal(await prisma.workspaceItem.count({where:{tenantId:tenant.id,collection:"PROPERTIES"}}),1);
  const blocked=await request(app).post("/api/v1/workspace/properties").set("Origin",env.allowedOrigins[0]).set("Cookie",cookie).send({...payload,requestId:randomUUID(),title:"online casino bonus"});
  assert.equal(blocked.status,422);assert.equal(await prisma.workspaceItem.count({where:{tenantId:tenant.id,collection:"PROPERTIES"}}),1);
  console.log(JSON.stringify({submittedWithOneRequest:true,noProviderCredentialsNeeded:true,visibleToAdmin:true,auditedManualReview:true,replayCreatesNoDuplicate:true,blockedContentRejected:true}));
  if(process.argv.includes("--ui")){
    const result=spawnSync(process.execPath,[fileURLToPath(new URL("../../../scripts/verify-profile-dropdown.cjs",import.meta.url))],{
      cwd:fileURLToPath(new URL("../../../",import.meta.url)),env:{...process.env,TEST_SESSION_COOKIE_NAME:env.SESSION_COOKIE_NAME,TEST_SESSION_TOKEN:session.token},stdio:"inherit"});
    assert.equal(result.status,0,"Profile dropdown verification failed");
  }
}finally{
  env.GEMINI_API_KEY=key;
  // Only records in the verification tenant are removed.
  await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
  await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
  await prisma.masterItem.updateMany({where:{tenantId:tenant.id},data:{parentId:null}});
  await prisma.tenant.delete({where:{id:tenant.id}});
  await Promise.all([file,file+".json"].map(p=>unlink(p).catch(()=>{})));
  await prisma.$disconnect();
}

