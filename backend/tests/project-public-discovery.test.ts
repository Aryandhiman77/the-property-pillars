import assert from "node:assert/strict";
import {test} from "node:test";
import {Prisma} from "@prisma/client";
import {projectDevelopmentValue,projectDevelopmentLabel} from "@the-property-pillar/contracts";
import {prisma} from "../src/database/prisma.js";
import {publicProjectWhere,publicProjectSql,publicProjectListingWhere} from "../src/projects/public-visibility.js";
import {access,hierarchy} from "../src/projects/service.js";
import {saveUnits,createListing} from "../src/projects/inventory.js";
import {unit} from "../src/projects/validation.js";
import {syncProperty} from "../src/properties/domain.js";

test("project browsing labels preserve legacy classifications and optional plot hierarchy",()=>{
 for(const value of ["Residential","Commercial","Industrial","Plotted development","Mixed use","Retail","Hospitality","Other"])assert.equal(projectDevelopmentValue(projectDevelopmentLabel(value)),value);
 assert(unit.safeParse({number:"Plot 1",code:"P1",configurationId:"config"}).success);
});
test("project discovery agrees across SQL/ORM and optional inventory stays private until publication",{skip:process.env.RUN_PROJECT_DISCOVERY_DB_CHECK!=="1"},async()=>{
 assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname));
 const marker="project-discovery-test-"+Date.now(),rollback=new Error("ROLLBACK_PROJECT_DISCOVERY"),before=await prisma.builderProject.count();
 try{await prisma.$transaction(async tx=>{
  await tx.tenant.create({data:{id:marker,name:"Project fixture",isDemo:false}});
  const user=await tx.user.create({data:{tenantId:marker,fullName:"Builder fixture",role:"BUILDER"}});
  const profile=await tx.domainProfile.create({data:{userId:user.id,role:"BUILDER",verification:"VERIFIED",builderProfile:{create:{brandName:"Fixture Builders"}}}});
  const make=async(suffix:string,status:"PUBLISHED"|"DRAFT"="PUBLISHED",moderation:"APPROVED"|"DRAFT"|"REJECTED"="APPROVED",publication:"PUBLISHED"|"UNPUBLISHED"="PUBLISHED",publicAt:Date|null=new Date(),builder=true)=>{
   const item=await tx.workspaceItem.create({data:{tenantId:marker,ownerId:user.id,collection:"BUILDER_PROJECTS",title:suffix,status,publicAt,data:{}}});
   return tx.builderProject.create({data:{id:item.id,tenantId:marker,reference:marker+suffix,slug:marker+suffix,name:suffix,moderation,publication,builderProfileId:builder?profile.id:null}});
  };
  const good=await make("good");await make("workspace-draft","DRAFT");await make("moderation-draft","PUBLISHED","DRAFT");await make("rejected","PUBLISHED","REJECTED");await make("unpublished","PUBLISHED","APPROVED","UNPUBLISHED");await make("missing-public-at","PUBLISHED","APPROVED","PUBLISHED",null);await make("missing-builder","PUBLISHED","APPROVED","PUBLISHED",new Date(),false);
  assert.deepEqual((await tx.builderProject.findMany({where:publicProjectWhere(marker),select:{id:true}})).map(row=>row.id),[good.id]);
  const sql=await tx.$queryRaw<{id:string}[]>(Prisma.sql`SELECT source.id FROM "BuilderProject" source WHERE ${publicProjectSql(marker,Prisma.sql`source.id`)}`);
  assert.deepEqual(sql.map(row=>row.id),[good.id]);assert.equal(await tx.builderProject.count({where:publicProjectWhere(marker+"-other")}),0);
  const session={tenantId:marker,userId:user.id,role:"BUILDER" as const,sessionId:marker,name:user.fullName};
  const owned=await access(tx,session,good.id);
  await assert.rejects(()=>access(tx,{...session,role:"BUYER"},good.id));await assert.rejects(()=>access(tx,{...session,userId:"unrelated"},good.id));
  await hierarchy(tx,good.id);await assert.rejects(()=>hierarchy(tx,good.id,"foreign-phase"));await assert.rejects(()=>hierarchy(tx,good.id,null,"foreign-tower"));
  const category=await tx.masterItem.create({data:{tenantId:marker,kind:"PROPERTY_CATEGORY",code:"PLOT_LAND",name:"Plots and land"}});
  const type=await tx.masterItem.create({data:{tenantId:marker,kind:"PROPERTY_TYPE",code:"RESIDENTIAL_PLOT",name:"Residential Plot",parentId:category.id}});
  const area=await tx.masterItem.create({data:{tenantId:marker,kind:"AREA_UNIT",code:"SQFT",name:"sq ft"}});
  const config=await tx.projectConfiguration.create({data:{projectId:good.id,name:"Plot",categoryId:category.id,typeId:type.id,areaUnitId:area.id,plotArea:1500,startingPrice:2500000,currency:"INR",priceMode:"EXACT",declaredUnits:1}});
  const [saved]=await saveUnits(tx,owned,user.id,[{number:"Plot 1",code:"P1",configurationId:config.id}]);
  const listing=await createListing(tx,owned,saved!.id,user.id);
  let item=await tx.workspaceItem.findUniqueOrThrow({where:{id:listing.id}});
  assert.equal(item.status,"DRAFT");
  const property=await tx.property.findUniqueOrThrow({where:{id:item.id}});
  assert.equal(property.projectId,good.id);assert.equal(property.projectUnitId,saved!.id);
  item=await tx.workspaceItem.update({where:{id:item.id},data:{data:{...(item.data as Prisma.JsonObject),ownershipDetails:"Freehold",availableUtilities:"Water connection",approvalInformation:"Approved layout"}}});
  await syncProperty(tx,item);
  assert.equal(await tx.propertySpecification.count({where:{propertyId:item.id,key:{in:["ownershipDetails","availableUtilities","approvalInformation"]}}}),3);
  assert.equal((await tx.propertySpecification.findFirstOrThrow({where:{propertyId:item.id,key:"availableUtilities"}})).textValue,"Water connection");
  assert.equal(await tx.property.count({where:{id:item.id,...publicProjectListingWhere(marker)}}),0);
  await tx.workspaceItem.update({where:{id:item.id},data:{status:"PUBLISHED",publicAt:new Date()}});
  await tx.property.update({where:{id:item.id},data:{moderationState:"APPROVED",publicationState:"PUBLISHED",availability:"AVAILABLE"}});
  assert.equal(await tx.property.count({where:{id:item.id,...publicProjectListingWhere(marker)}}),1);
  await tx.domainProfile.update({where:{id:profile.id},data:{verification:"SUSPENDED"}});
  assert.equal(await tx.builderProject.count({where:publicProjectWhere(marker)}),0);
  await tx.domainProfile.update({where:{id:profile.id},data:{verification:"VERIFIED"}});
  await tx.tenant.update({where:{id:marker},data:{isDemo:true}});
  assert.equal(await tx.builderProject.count({where:publicProjectWhere(marker)}),0);
  throw rollback;
 },{timeout:30000});}catch(error){if(error!==rollback)throw error;}
 assert.equal(await prisma.builderProject.count(),before);assert.equal(await prisma.tenant.count({where:{id:{startsWith:marker}}}),0);
});
