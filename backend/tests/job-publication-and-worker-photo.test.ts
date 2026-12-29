import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {mkdir,unlink} from "node:fs/promises";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {parseEnv} from "node:util";
import {test} from "node:test";
import request from "supertest";
import sharp from "sharp";

test("employer publication, content review, worker photos and category reconciliation",{skip:process.env.RUN_JOB_POST_INTEGRATION!=="1",timeout:180000},async t=>{
 process.env.DATABASE_URL??=parseEnv(readFileSync(new URL("../../.env",import.meta.url),"utf8")).DATABASE_URL;
 process.env.NODE_ENV="test";
 const {env}=await import("../src/config/env.js");
 const target=new URL(env.DATABASE_URL);assert(["localhost","127.0.0.1"].includes(target.hostname));assert.equal(target.port,"55433");
 const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{sessionService}=await import("../src/services/session.service.js");
 const {USER_ROLES,jobPosterRoles,materialCategories,materialCategoryImage}=await import("@the-property-pillar/contracts");
 const {contentModerationProvider,ModerationUnavailable}=await import("../src/workspace/moderation-provider.js");
 const {reviewMaterialCategories,assertDistinctMaterialCategory}=await import("../src/materials/category-maintenance.js");
 const {uploadDirectory}=await import("../src/uploads/images.js");
 const tenant=await db.tenant.create({data:{name:"Isolated employer and photo checks"}}),previousTenant=env.PUBLIC_TENANT_ID,files:string[]=[];
 env.PUBLIC_TENANT_ID=tenant.id;
 const origin=env.allowedOrigins[0]!,prefix="/api/v1";
 let verdict:"pass"|"adult"|"illegal"|"unavailable"="pass";
 const checks:Record<string,string>[]=[];
 const review=t.mock.method(contentModerationProvider,"check",async({fields}:{fields:Record<string,string>})=>{
  checks.push(fields);
  if(verdict==="unavailable")throw new ModerationUnavailable("SERVICE_UNAVAILABLE");
  return verdict==="pass"?[]:[{field:"description",reason:verdict,excerpt:"fixture flagged passage"}];
 });
 try{
  const actors=await Promise.all(USER_ROLES.map(async role=>{
   const user=await db.user.create({data:{tenantId:tenant.id,role,fullName:role+" fixture",email:randomUUID()+"@example.invalid",passwordHash:"fixture",status:"ACTIVE"}});
   const issued=await sessionService.issue({tenantId:tenant.id,userId:user.id,role,passwordHash:"fixture"});
   return {...user,cookie:env.SESSION_COOKIE_NAME+"="+issued.token};
  }));
  const data={employerName:"Fixture employer",employmentType:"CONTRACT",workMode:"ON_SITE",countryCode:"GB",city:"London",state:"London",postalCode:"SW1A1AA",salaryMin:20000,salaryMax:40000,currency:"GBP",experienceYears:2,skills:["Carpentry"],responsibilities:["Install wooden fittings"],qualifications:["Relevant skills"],benefits:["Paid leave"],applicationDeadline:"2050-01-01"};
  const payload={title:"Carpenter",description:"Install and repair wooden fittings for residential and commercial customers.",status:"PUBLISHED",data};
  const post=(actor:typeof actors[number],body:object)=>request(app).post(prefix+"/workspace/jobs").set("Origin",origin).set("Cookie",actor.cookie).send(body);
  const patch=(actor:typeof actors[number],id:string,body:object)=>request(app).patch(prefix+"/workspace/jobs/"+id).set("Origin",origin).set("Cookie",actor.cookie).send(body);
  let ownedId="";
  await t.test("only the four employer roles and admin can post; publication checks every public field once",async()=>{
   for(const actor of actors){
    const before=checks.length,result=await post(actor,payload),allowed=jobPosterRoles.some(role=>role===actor.role);
    assert.equal(result.status,allowed?201:403,actor.role+": "+JSON.stringify(result.body.error));
    assert.equal(checks.length-before,allowed?1:0);
    if(!allowed)continue;
    assert.equal(result.body.data.status,"PUBLISHED");assert((await db.workspaceItem.findUniqueOrThrow({where:{id:result.body.data.id}})).publicAt);
    assert.equal(result.body.data.data.jobType,payload.title);
    for(const field of ["title","description","employerName","salaryMin","salaryMax","currency","skills","responsibilities","qualifications","benefits"])
     assert(checks.at(-1)![field],"Moderation missing "+field);
    assert.equal(checks.at(-1)!.jobType,undefined);
    if(actor.role==="DEALER")ownedId=result.body.data.id;
   }
  });
  const dealer=actors.find(actor=>actor.role==="DEALER")!,vendor=actors.find(actor=>actor.role==="VENDOR")!,admin=actors.find(actor=>actor.role==="ADMIN")!;
  await t.test("published owner edits are rechecked; other employers cannot edit",async()=>{
   const before=checks.length;
   const changed=await patch(dealer,ownedId,{title:"Senior carpenter"});assert.equal(changed.status,200,JSON.stringify(changed.body.error));assert.equal(changed.body.data.status,"PUBLISHED");assert.equal(checks.length,before+1);
   await patch(vendor,ownedId,{title:"Someone else's job"}).expect(403);
  });
  await t.test("drafts stay private; flagged and unavailable checks cannot publish or bypass review",async()=>{
   const draft=await post(dealer,{...payload,status:"DRAFT"});assert.equal(draft.status,201,JSON.stringify(draft.body.error));assert.equal((await db.workspaceItem.findUniqueOrThrow({where:{id:draft.body.data.id}})).publicAt,null);
   const before=await db.workspaceItem.count({where:{tenantId:tenant.id,collection:"JOBS"}});
   for(const reason of ["adult","illegal"] as const){
    verdict=reason;
    const rejected=await post(dealer,{...payload,description:payload.description+" fixture flagged passage"});assert.equal(rejected.status,422,JSON.stringify(rejected.body));
    assert.equal(rejected.body.error.details.issues[0].reason,reason);assert(rejected.body.error.details.fieldErrors.description);
   }
   verdict="unavailable";
   await post(dealer,payload).expect(503);
   await patch(dealer,draft.body.data.id,{status:"PUBLISHED"}).expect(503);
   assert.equal((await db.workspaceItem.findUniqueOrThrow({where:{id:draft.body.data.id}})).status,"DRAFT");
   const bypass=await patch(admin,draft.body.data.id,{status:"PUBLISHED",manualReview:{attemptId:draft.body.data.id,confirmed:true}});assert.equal(bypass.status,422,JSON.stringify(bypass.body));
   assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id,collection:"JOBS"}}),before);
   await patch(dealer,ownedId,{status:"PAUSED"}).expect(200);
   assert.equal((await db.workspaceItem.findUniqueOrThrow({where:{id:ownedId}})).publicAt,null);
   verdict="pass";
   await post(dealer,{...payload,data:{...data,salaryMax:100}}).expect(422);
  });
  await t.test("a worker logo is public only while the owning worker has a published profile",async()=>{
   const worker=actors.find(actor=>actor.role==="BLUE_COLLAR_WORKER")!,filename=randomBytes(32).toString("hex")+".webp",url=prefix+"/uploads/"+filename;
   await mkdir(uploadDirectory,{recursive:true});
   await sharp({create:{width:8,height:8,channels:3,background:"#177975"}}).webp().toFile(join(uploadDirectory,filename));files.push(filename);
   const {writeFile}=await import("node:fs/promises");await writeFile(join(uploadDirectory,filename+".json"),JSON.stringify({tenantId:tenant.id,userId:worker.id,purpose:"account:logoUrl"}),{flag:"wx"});files.push(filename+".json");
   await db.user.update({where:{id:worker.id},data:{profileLogoUrl:url}});
   await request(app).get(url).expect(404);
   const listing=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:worker.id,collection:"WORKER_PROFILES",title:"Fixture worker",status:"AVAILABLE",publicAt:new Date(),data:{}}});
   for(const status of ["AVAILABLE","BUSY"]){await db.workspaceItem.update({where:{id:listing.id},data:{status}});await request(app).get(url).expect(200);}
   await db.workspaceItem.update({where:{id:listing.id},data:{status:"DRAFT",publicAt:null}});await request(app).get(url).expect(404);
   await db.workspaceItem.update({where:{id:listing.id},data:{status:"AVAILABLE",publicAt:new Date()}});
   await db.user.update({where:{id:worker.id},data:{status:"SUSPENDED"}});await request(app).get(url).expect(404);
  });
  await t.test("category similarity review preserves product references and category identities",async()=>{
   const canonical=await db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code:"PAINTS",name:"Paints"}});
   const alias=await db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code:"PAINT",name:"Paint"}});
   const child=await db.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_SUBCATEGORY",code:"MATT",name:"Matt",parentId:alias.id}});
   const workspace=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:vendor.id,collection:"MATERIAL_PRODUCTS",title:"Paint fixture",status:"PUBLISHED",publicAt:new Date(),data:{category:"PAINT",categoryId:alias.id,categoryName:"Paint"}}});
   await db.materialProduct.create({data:{id:workspace.id,tenantId:tenant.id,categoryId:alias.id}});
   await db.$transaction(async tx=>{await reviewMaterialCategories(tx,tenant.id);});
   assert.equal((await db.masterItem.findUniqueOrThrow({where:{id:alias.id}})).active,true);
   assert.equal((await db.masterItem.findUniqueOrThrow({where:{id:canonical.id}})).imageUrl,null);
   assert.equal((await db.masterItem.findUniqueOrThrow({where:{id:child.id}})).parentId,alias.id);
   assert.equal((await db.materialProduct.findUniqueOrThrow({where:{id:workspace.id}})).categoryId,alias.id);
   assert.deepEqual((await db.workspaceItem.findUniqueOrThrow({where:{id:workspace.id}})).data,{category:"PAINT",categoryId:alias.id,categoryName:"Paint"});
   await assert.rejects(db.$transaction(tx=>assertDistinctMaterialCategory(tx,tenant.id,"PAINT","Paint")),{code:"DUPLICATE_CATEGORY"});
   await db.$transaction(async tx=>{assert.deepEqual(await reviewMaterialCategories(tx,tenant.id),[{id:alias.id,code:"PAINT",candidate:"PAINTS",requiresProductReview:true}]);});
   assert.equal(await db.materialProduct.count({where:{tenantId:tenant.id}}),1);
   for(const category of materialCategories){
    const file=fileURLToPath(new URL("../../frontend/public"+materialCategoryImage(category.value),import.meta.url));
    const metadata=await sharp(file).metadata();assert.equal(metadata.format,"png");assert.equal(metadata.width,512);assert.equal(metadata.height,384);
   }
  });
 }finally{
  review.mock.restore();env.PUBLIC_TENANT_ID=previousTenant;
  // Remove dependent category links before deleting this isolated tenant.
  await db.masterItem.updateMany({where:{tenantId:tenant.id},data:{parentId:null}});
  await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await db.tenant.delete({where:{id:tenant.id}});
  for(const filename of files)await unlink(join(uploadDirectory,filename));
  await db.$disconnect();
 }
});
