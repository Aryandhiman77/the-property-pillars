import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {app} from "../src/app.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {sessionService} from "../src/services/session.service.js";

test("existing admin dictionaries enforce dependencies, audit edits and preserve separate workflow states",{skip:process.env.RUN_ADMIN_MASTERS_CHECK!=="1",timeout:60000},async()=>{
  assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenants=await Promise.all(["Master audit fixture","Foreign master audit fixture"].map(name=>prisma.tenant.create({data:{name,masterCatalogVersion:10}})));
  const tenant=tenants[0]!,foreign=tenants[1]!,prefix="/api/v1/profiles/masters";
  try{
    const admin=await prisma.user.create({data:{tenantId:tenant.id,role:"ADMIN",fullName:"Fixture administrator",passwordHash:"fixture"}});
    const buyer=await prisma.user.create({data:{tenantId:tenant.id,role:"BUYER",fullName:"Fixture member",passwordHash:"fixture"}});
    const outsider=await prisma.user.create({data:{tenantId:foreign.id,role:"ADMIN",fullName:"Foreign fixture administrator",passwordHash:"fixture"}});
    const cookies=await Promise.all([admin,buyer,outsider].map(async user=>{
      const issued=await sessionService.issue({tenantId:user.tenantId,userId:user.id,role:user.role,passwordHash:"fixture"});
      return env.SESSION_COOKIE_NAME+"="+issued.token;
    }));
    const send=(method:"get"|"post"|"patch"|"delete",path:string,body?:object,cookie=cookies[0]!)=>{
      const query=request(app)[method](path).set("Origin",env.allowedOrigins[0]!).set("Cookie",cookie);return body?query.send(body):query;
    };
    await request(app).get(prefix+"/missing/review").expect(401);
    await send("post",prefix,{kind:"AMENITY",code:"DENIED",name:"Denied"},cookies[1]).expect(403);
    const create=async(data:object)=>(await send("post",prefix,data).expect(201)).body.data;
    const root=await create({kind:"PROPERTY_CATEGORY",name:"Test residential category",code:"TEST_RESIDENTIAL",sortOrder:9});
    const child=await create({kind:"PROPERTY_TYPE",parentId:root.id,name:"Test dwelling",code:"TEST_DWELLING"});
    const profile=await prisma.domainProfile.create({data:{userId:buyer.id,role:"BUYER",verification:"NOT_SUBMITTED",choices:{create:{masterId:root.id,field:"testCategory"}}}});
    const listing=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,collection:"PROPERTIES",title:"Fixture unpublished property",status:"DRAFT",data:{category:root.code}}});
    const review=(await send("get",prefix+"/"+root.id+"/review").expect(200)).body.data;
    assert.equal(review.dependencies.descendants,1);assert.equal(review.dependencies.activeDescendants,1);
    assert(review.dependencies.references.some((row:{label:string;count:number})=>row.label==="ProfileChoice.master"&&row.count===1));
    assert.equal(review.dependencies.legacyCandidates,1);assert.equal(review.history[0].action,"CREATED");
    assert.equal(review.history[0].actor.fullName,admin.fullName);
    await send("get",prefix+"/"+root.id+"/review",undefined,cookies[1]).expect(403);
    await send("get",prefix+"/"+root.id+"/review",undefined,cookies[2]).expect(404);
    await send("patch",prefix+"/"+root.id,{active:false},cookies[2]).expect(404);
    const failed=await send("patch",prefix+"/"+root.id,{active:false,expectedUpdatedAt:root.updatedAt}).expect(409);
    assert.equal(failed.body.error.code,"MASTER_DEPENDENCIES");
    assert.equal(await prisma.masterItemChange.count({where:{masterId:root.id}}),1,"Rejected edits add no history");
    await send("patch",prefix+"/"+root.id,{active:false,acknowledgeDependencies:true,expectedUpdatedAt:root.updatedAt}).expect(200);
    assert.equal((await prisma.masterItem.findUniqueOrThrow({where:{id:child.id}})).active,true,"No cascade modification of children");
    assert.equal((await prisma.profileChoice.findMany({where:{profileId:profile.id}}))[0]!.masterId,root.id);
    assert.equal((await send("get",prefix+"?kind=PROPERTY_CATEGORY&all=1&status=INACTIVE").expect(200)).body.data.items[0].id,root.id);
    assert.equal((await send("get",prefix+"?kind=PROPERTY_TYPE&all=1",undefined,cookies[1]).expect(200)).body.data.items.length,0,"Inactive ancestors stay hidden from non-admin selection");
    await send("patch",prefix+"/"+child.id,{active:true}).expect(409);
    await send("patch",prefix+"/"+root.id,{name:"Stale overwrite",expectedUpdatedAt:root.updatedAt}).expect(409);
    const current=await prisma.masterItem.findUniqueOrThrow({where:{id:root.id}});
    await send("patch",prefix+"/"+root.id,{name:"Renamed residential category",sortOrder:3,active:true,expectedUpdatedAt:current.updatedAt.toISOString()}).expect(200);
    const searched=(await send("get",prefix+"?kind=PROPERTY_CATEGORY&all=1&q=TEST_RESIDENTIAL&status=ACTIVE").expect(200)).body.data.items;
    assert.equal(searched.length,1);assert.equal(searched[0].id,root.id);assert.equal(searched[0].sortOrder,3);assert(searched[0].aliases.includes(root.name));
    const attribute=await create({kind:"AREA_UNIT",code:"TEST_UNIT",name:"Test unit"});
    assert.equal((await send("get",prefix+"?kind=AREA_UNIT&all=1&q=TEST_UNIT").expect(200)).body.data.items[0].id,attribute.id);
    const professional=await create({kind:"PROFESSIONAL_CATEGORY",code:"TEST_SERVICE",name:"Test service"});assert.equal(professional.active,false);
    await send("patch",prefix+"/"+root.id,{verification:"VERIFIED",published:true}).expect(422);
    await send("delete",prefix+"/"+root.id).expect(404);
    await assert.rejects(prisma.masterItem.delete({where:{id:root.id}}),/foreign key constraint|foreign key.*violated/i);
    const history=(await send("get",prefix+"/"+root.id+"/review").expect(200)).body.data.history;
    assert.deepEqual(history.map((item:{action:string})=>item.action),["ACTIVATED","DEACTIVATED","CREATED"]);
    assert.equal(history[1].before.active,true);assert.equal(history[1].after.active,false);
    assert.equal((await prisma.domainProfile.findUniqueOrThrow({where:{id:profile.id}})).verification,"NOT_SUBMITTED");
    assert.equal((await prisma.user.findUniqueOrThrow({where:{id:buyer.id}})).role,"BUYER");
    assert.deepEqual((await prisma.workspaceItem.findUniqueOrThrow({where:{id:listing.id}})).data,{category:root.code});
    assert.equal((await prisma.workspaceItem.findUniqueOrThrow({where:{id:listing.id}})).status,"DRAFT");

    const material=await create({kind:"MATERIAL_CATEGORY",code:"FIXTURE_LIME",name:"Fixture lime"});
    await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:admin.id,collection:"MATERIAL_PRODUCTS",title:"Private lime offer",status:"DRAFT",data:{category:material.code}}});
    const importPath="/api/v1/material-catalog/categories/import",csv="name,code,sortOrder,active\nFixture lime,FIXTURE_LIME,5,false\n";
    const plan=(await send("post",importPath,{csv,mode:"preview"}).expect(200)).body.data;
    assert.equal(plan.deactivations[0].legacyCandidates,1);assert.equal(plan.versions.FIXTURE_LIME,material.updatedAt);
    await send("post",importPath,{csv,mode:"apply",versions:plan.versions}).expect(409);
    await send("post",importPath,{csv,mode:"apply",versions:plan.versions,acknowledgeDependencies:true}).expect(200);
    assert.equal((await prisma.masterItemChange.findFirstOrThrow({where:{masterId:material.id},orderBy:{createdAt:"desc"}})).action,"DEACTIVATED");
    await send("post",importPath,{csv,mode:"apply",versions:plan.versions,acknowledgeDependencies:true}).expect(409);
    await send("post",importPath,{csv,mode:"preview"},cookies[1]).expect(403);
  }finally{
    const tenantIds=tenants.map(tenant=>tenant.id);
    await prisma.masterItemChange.deleteMany({where:{tenantId:{in:tenantIds}}});
    await prisma.workspaceItem.deleteMany({where:{tenantId:{in:tenantIds}}});
    await prisma.user.deleteMany({where:{tenantId:{in:tenantIds}}});
    await prisma.masterItem.deleteMany({where:{tenantId:{in:tenantIds},parentId:{not:null}}});
    await prisma.masterItem.deleteMany({where:{tenantId:{in:tenantIds}}});
    await prisma.tenant.deleteMany({where:{id:{in:tenantIds}}});
    await prisma.$disconnect();
  }
});
