import assert from "node:assert/strict";
import {test} from "node:test";
import request from "supertest";
import {recruitmentCategories,recruitmentCategoryLabel,jobEmploymentValues,jobWorkModeValues,jobEmploymentLabel,jobWorkModeLabel,canApplyForJobs,jobPosterRoles} from "@the-property-pillar/contracts";
import {syncRecruitmentCatalogue} from "../src/profiles/job-catalogue.js";
import {masterSeed} from "../src/profiles/masters.js";
import {catalogueRows} from "../src/profiles/catalogue.js";
import {normaliseListingTaxonomy} from "../src/profiles/listing-taxonomy.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {app} from "../src/app.js";

test("eight recruitment categories keep stable codes and 39 role suggestions separate from employment and work mode",()=>{
 assert.equal(recruitmentCategories.length,8);assert.equal(recruitmentCategories.flatMap(row=>row.positions).length,39);
 assert.equal(new Set(recruitmentCategories.map(row=>row.code)).size,8);
 assert.equal(recruitmentCategoryLabel("ARCHITECTURE","Architecture"),"Architecture and interiors");
 assert.equal(recruitmentCategoryLabel("ENGINEERING","Custom engineering careers"),"Custom engineering careers");
 assert.deepEqual(jobEmploymentValues,["FULL_TIME","PART_TIME","CONTRACT","INTERNSHIP"]);
 assert.deepEqual(jobWorkModeValues,["ON_SITE","HYBRID","REMOTE"]);
 assert.equal(jobEmploymentLabel("Civil Engineer"),"");assert.equal(jobEmploymentLabel("Full Time"),"Full-time");assert.equal(jobWorkModeLabel("Remote"),"Remote");
 assert(!canApplyForJobs("BLUE_COLLAR_WORKER"));assert(canApplyForJobs("VENDOR"));assert(jobPosterRoles.includes("PROFESSIONAL"));
});
test("job catalogue sync, public filters and historical classifications preserve vacancies and stable IDs",{skip:process.env.RUN_JOB_STRUCTURE_CHECK!=="1",timeout:60000},async()=>{
 assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:"Section 12 isolated job discovery",masterCatalogVersion:10}}),prior=env.PUBLIC_TENANT_ID;
 env.PUBLIC_TENANT_ID=tenant.id;
 try{
  const originals=await Promise.all(["Engineering","Architecture","Real Estate Sales","Construction Management","Legal","Administration","Other"].map(name=>prisma.masterItem.create({data:masterSeed(tenant.id,"JOB_CATEGORY",name.toUpperCase().replaceAll(" ","_"),name)})));
  assert.equal((await prisma.$transaction(tx=>syncRecruitmentCatalogue(tx,tenant.id))).added,3);
  assert.equal((await prisma.$transaction(tx=>syncRecruitmentCatalogue(tx,tenant.id))).added,0);
  for(const original of originals)assert.deepEqual(await prisma.masterItem.findUnique({where:{id:original.id}}),original);
  const categories=await catalogueRows(tenant.id,["JOB_CATEGORY"]);assert.equal(categories.length,10);
  const owner=await prisma.user.create({data:{tenantId:tenant.id,role:"DEALER",fullName:"Fixture property employer"}}),suspended=await prisma.user.create({data:{tenantId:tenant.id,role:"BUILDER",fullName:"Suspended fixture",status:"SUSPENDED"}});
  const job=async(title:string,data:Record<string,unknown>,status="PUBLISHED",publicAt:Date|null=new Date(),ownerId=owner.id)=>prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId,collection:"JOBS",title,description:"Recruitment fixture for a property and construction employer.",status,publicAt,data:data as never}});
  const plumber=await job("Plumber vacancy",{category:"SKILLED_TRADES",employmentType:"CONTRACT",workMode:"ON_SITE",countryCode:"IN",city:"Ambala"});
  const engineer=await job("MEP engineer vacancy",{category:originals[0]!.id,employmentType:"PART_TIME",workMode:"REMOTE",countryCode:"IN",city:"Noida"});
  await job("Site supervisor",{category:"Construction Management",employmentType:"FULL_TIME",workMode:"HYBRID",countryCode:"IN",city:"Ambala"});
  const historical=await job("Legacy frontdesk vacancy",{category:"Historical category text",countryCode:"IN",city:"Ambala"});
  await job("Draft plumber",{},"DRAFT");await job("Private plumber",{},"PUBLISHED",null);await job("Suspended employer plumber",{employmentType:"INTERNSHIP"},"PUBLISHED",new Date(),suspended.id);
  await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:owner.id,collection:"WORKER_PROFILES",title:"Plumber repair services",status:"AVAILABLE",publicAt:new Date(),data:{trade:"PLUMBER"}}});
  const get=async(query:Record<string,string>={})=>(await request(app).get("/api/v1/public/jobs/search").query({locationMode:"all",...query}).expect(200)).body.data;
  assert.equal((await get()).total,4);
  assert.equal((await get({jobCategory:categories.find(row=>row.code==="SKILLED_TRADES")!.id})).items[0].id,plumber.id);
  assert.equal((await get({jobCategory:"ENGINEERING"})).items[0].id,engineer.id);
  assert.equal((await get({jobCategory:"Architecture and interiors"})).total,0);
  assert.equal((await get({employment:"CONTRACT",workMode:"REMOTE"})).total,0);
  assert.equal((await get({employment:"PART_TIME",workMode:"REMOTE"})).total,1);
  assert.equal((await get({workMode:"ON_SITE"})).items[0].id,plumber.id);
  assert.equal((await get({q:"Plumber"})).total,1);
  const facets=(await request(app).get("/api/v1/public/jobs/facets").query({locationMode:"all"}).expect(200)).body.data;
  assert(!facets.employment?.includes("INTERNSHIP")&&!facets.employmentType?.includes("INTERNSHIP"));
  const preserved={category:"Historical category text"};await normaliseListingTaxonomy(tenant.id,"jobs",preserved,preserved);assert.equal(preserved.category,"Historical category text");
  assert.deepEqual(await prisma.workspaceItem.findUnique({where:{id:historical.id}}),historical);
  await assert.rejects(normaliseListingTaxonomy(tenant.id,"jobs",{category:"Unrecognised new category"}));
 }finally{
  env.PUBLIC_TENANT_ID=prior;
  await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});await prisma.masterItem.deleteMany({where:{tenantId:tenant.id}});await prisma.tenant.delete({where:{id:tenant.id}});
 }
});
