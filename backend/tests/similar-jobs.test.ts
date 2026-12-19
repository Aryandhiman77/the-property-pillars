import test from "node:test";
import assert from "node:assert/strict";

test("similar jobs are ranked before limiting, exclude the current job and keep tenant/publication boundaries",{skip:process.env.RUN_JOB_DISCOVERY_INTEGRATION!=="1",timeout:60000},async()=>{
  process.env.NODE_ENV="test";
  const {workspacePrisma:db}=await import("../src/workspace/db.js");
  const {similarJobs}=await import("../src/workspace/similar-jobs.js");
  const rollback=new Error("TEST_ROLLBACK");
  try {
    await db.$transaction(async tx=>{
      const tenant=await tx.tenant.create({data:{name:"Temporary job discovery test"}});
      const other=await tx.tenant.create({data:{name:"Temporary foreign tenant"}});
      const owner=await tx.user.create({data:{tenantId:tenant.id,role:"ADMIN",fullName:"Temporary job test employer",email:tenant.id+"@jobs-test.invalid"}});
      const foreignOwner=await tx.user.create({data:{tenantId:other.id,role:"ADMIN",fullName:"Temporary foreign employer",email:other.id+"@jobs-test.invalid"}});
      const data={jobType:"Developer",skills:["React","Node.js"],city:"Ambala",employmentType:"CONTRACT",workMode:"ON_SITE"};
      const source=await tx.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"JOBS",title:"Full Stack Developer",status:"PUBLISHED",publicAt:new Date(),data}});
      await tx.workspaceItem.createMany({data:Array.from({length:25},(_,index)=>({tenantId:tenant.id,ownerId:owner.id,collection:"JOBS" as const,title:`Developer ${index}`,status:"PUBLISHED",publicAt:new Date(),data}))});
      const hidden=await tx.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"JOBS",title:"Draft developer",status:"DRAFT",publicAt:new Date(),data}});
      const expired=await tx.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"JOBS",title:"Expired developer",status:"PUBLISHED",publicAt:new Date(),data:{...data,applicationDeadline:"2000-01-01"}}});
      const foreign=await tx.workspaceItem.create({data:{tenantId:other.id,ownerId:foreignOwner.id,collection:"JOBS",title:"Foreign developer",status:"PUBLISHED",publicAt:new Date(),data}});
      const unrelated=await tx.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"JOBS",title:"Office administrator",status:"PUBLISHED",publicAt:new Date(),data:{jobType:"Administrator",city:"Delhi"}}});
      const result=await similarJobs(tenant.id,source.id,tx);
      assert.equal(result?.length,20);
      assert.equal(new Set(result?.map(item=>item.id)).size,20);
      assert.ok(result?.every(item=>item.tenantId===tenant.id&&![source.id,hidden.id,expired.id,foreign.id,unrelated.id].includes(item.id)));
      assert.equal(await similarJobs(tenant.id,foreign.id,tx),null);
      assert.equal(await similarJobs(tenant.id,hidden.id,tx),null);
      throw rollback;
    },{timeout:45000});
  } catch(error) {if(error!==rollback)throw error;}
  finally {await db.$disconnect();}
});
