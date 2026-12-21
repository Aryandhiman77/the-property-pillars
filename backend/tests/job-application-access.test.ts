import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {unlink} from "node:fs/promises";
import {join} from "node:path";
import {parseEnv} from "node:util";
import request from "supertest";

test("job applications and private resumes work for every non-worker role",{skip:process.env.RUN_JOB_APPLICATION_INTEGRATION!=="1",timeout:180000},async()=>{
 process.env.DATABASE_URL??=parseEnv(readFileSync(new URL("../../.env",import.meta.url),"utf8")).DATABASE_URL;
 process.env.NODE_ENV="test";
 const {env}=await import("../src/config/env.js");
 const target=new URL(env.DATABASE_URL);assert(["127.0.0.1","localhost"].includes(target.hostname));assert.equal(target.port,"55433");
 const {app}=await import("../src/app.js"),{prisma:db}=await import("../src/database/prisma.js"),{sessionService}=await import("../src/services/session.service.js"),{USER_ROLES,canApplyForJobs}=await import("@the-property-pillar/contracts"),{uploadDirectory}=await import("../src/uploads/images.js");
 const tenant=await db.tenant.create({data:{name:"Isolated job application permissions"}}),previousTenant=env.PUBLIC_TENANT_ID,uploads:string[]=[];
 env.PUBLIC_TENANT_ID=tenant.id;
 const prefix="/api/v1",origin=env.allowedOrigins[0]!;
 try{
  const actors=await Promise.all(USER_ROLES.map(async role=>{
   const user=await db.user.create({data:{tenantId:tenant.id,role,fullName:role+" applicant",email:randomUUID()+"@example.invalid",passwordHash:"fixture",status:"ACTIVE"}});
   const session=await sessionService.issue({tenantId:tenant.id,userId:user.id,role,passwordHash:"fixture"});
   return{...user,cookie:env.SESSION_COOKIE_NAME+"="+session.token};
  }));
  const job=await db.workspaceItem.create({data:{tenantId:tenant.id,ownerId:actors.find(user=>user.role==="ADMIN")!.id,collection:"JOBS",title:"Isolated application test job",status:"PUBLISHED",publicAt:new Date(),data:{employerName:"Fixture employer",city:"Ambala"}}});
  const pdf=Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF");
  const post=(actor:typeof actors[number],path:string)=>request(app).post(prefix+path).set("Origin",origin).set("Cookie",actor.cookie);
  await request(app).post(prefix+"/uploads/resumes").set("Origin",origin).set("Content-Type","application/octet-stream").send(pdf).expect(401);
  await request(app).put(prefix+"/profiles/saved-jobs/"+job.id).set("Origin",origin).expect(401);
  let otherResume="";
  for(const actor of actors){
   const data={jobId:job.id,fullName:actor.fullName,email:actor.email,phone:"+919876543210",resumeUrl:"",consentAccepted:true};
   if(!canApplyForJobs(actor.role)){
    await post(actor,"/uploads/resumes").set("Content-Type","application/octet-stream").send(pdf).expect(403);
    await post(actor,"/workspace/jobApplications").send({title:"Worker application",data}).expect(403);
    await request(app).put(prefix+"/profiles/saved-jobs/"+job.id).set("Origin",origin).set("Cookie",actor.cookie).expect(403);
    continue;
   }
   const uploaded=await post(actor,"/uploads/resumes").set("Content-Type","application/octet-stream").send(pdf).expect(201),url=uploaded.body.data.url as string;
   uploads.push(url.split("/").at(-1)!);data.resumeUrl=url;
   for(const field of ["fullName","email","phone","resumeUrl"]){
    const incomplete:Record<string,unknown>={...data};delete incomplete[field];
    const result=await post(actor,"/workspace/jobApplications").send({title:"Incomplete application",data:incomplete});
    assert(result.status>=400&&result.status<500,actor.role+" must require "+field);
   }
   if(otherResume){
    const stolen=await post(actor,"/workspace/jobApplications").send({title:"Wrong resume owner",data:{...data,resumeUrl:otherResume}});
    assert(stolen.status>=400&&stolen.status<500);
    if(actor.role!=="ADMIN")await request(app).get(otherResume).set("Cookie",actor.cookie).expect(404);
   }
   const applied=await post(actor,"/workspace/jobApplications").send({title:"Application for "+job.title,data});
   assert.equal(applied.status,201,actor.role+": "+JSON.stringify(applied.body.error));
   assert.equal(applied.body.data.data.email,actor.email);assert.equal(applied.body.data.status,"SUBMITTED");
   const duplicate=await post(actor,"/workspace/jobApplications").send({title:"Duplicate application",data});assert(duplicate.status>=400&&duplicate.status<500);
   await request(app).get(url).set("Cookie",actor.cookie).expect(200);
   const saved=await request(app).put(prefix+"/profiles/saved-jobs/"+job.id).set("Origin",origin).set("Cookie",actor.cookie).expect(200);assert.equal(saved.body.data.saved,true);
   const status=await request(app).get(prefix+"/profiles/saved-jobs/"+job.id).set("Cookie",actor.cookie).expect(200);assert.equal(status.body.data.saved,true);
   const list=await request(app).get(prefix+"/profiles/saved-jobs").set("Cookie",actor.cookie).expect(200);assert.equal(list.body.data.length,1);
   await request(app).delete(prefix+"/profiles/saved-jobs/"+job.id).set("Origin",origin).set("Cookie",actor.cookie).expect(200);
   otherResume=url;
  }
  assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id,collection:"JOB_APPLICATIONS"}}),USER_ROLES.length-1);
 }finally{
  env.PUBLIC_TENANT_ID=previousTenant;
  await db.tenant.delete({where:{id:tenant.id}});
  const directory=join(uploadDirectory,"resumes",createHash("sha256").update(tenant.id).digest("hex"));
  for(const filename of uploads)await unlink(join(directory,filename));
  await db.$disconnect();
 }
});
