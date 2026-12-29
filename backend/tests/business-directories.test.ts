import assert from "node:assert/strict";
import {test} from "node:test";
import {businessSpecialisationLabels,businessSpecialisationChoices,businessSpecialisationValues,roleSections} from "@the-property-pillar/contracts";
import {fieldSchema} from "../src/profiles/profile.js";
import {builderQuery,loadBuilderDirectory,matchesBuilder} from "../src/workspace/builder-directory.js";
import {dealerQuery,matchesDealer,type DealerRow} from "../src/workspace/dealer-directory.js";
import {prisma} from "../src/database/prisma.js";

test("recommended specialisations share role-specific profile attributes and preserve every legacy choice",()=>{
  const previous={DEALER:["Residential Sale","Residential Rent","Commercial Sale","Commercial Lease","Plots/Land","Luxury","New Projects","Resale","Industrial","Investment"],BUILDER:["Residential","Commercial","Mixed Use","Plotted Development","Industrial","Retail","Hospitality","Other"]};
  for(const role of ["DEALER","BUILDER"] as const){
    const field=roleSections[role].flatMap(section=>section.fields).find(field=>field.key==="specializations")!;
    assert.equal(field.master,undefined);assert.deepEqual(field.options,businessSpecialisationValues(role));
    assert(fieldSchema(field).safeParse(previous[role]).success);
    assert(fieldSchema(field).safeParse(businessSpecialisationLabels(role,field.options!)).success);
  }
  assert(businessSpecialisationValues("BUILDER").includes("Township Development"));
  assert.deepEqual(businessSpecialisationLabels("DEALER",["Residential Sale","Residential Sales","Industrial","Custom legacy focus"]),["Residential Sales","Industrial Property","Custom legacy focus"]);
  assert.deepEqual(businessSpecialisationLabels("BUILDER",["Industrial","Mixed Use"]),["Industrial Development","Mixed-use Development"]);
  const saved=Object.freeze(["Residential Sale"]),choice=businessSpecialisationChoices("DEALER",saved).find(choice=>choice.label==="Residential Sales");
  assert.equal(choice?.value,"Residential Sale");assert.deepEqual(saved,["Residential Sale"]);
});

test("dealer specialisation filters accept legacy URL values without treating them as property types",()=>{
  const row:DealerRow={id:"dealer",name:"Agency",representative:"Agent",about:"",logo:null,aliases:["dealer"],countries:["IN"],states:["Haryana"],cities:["Ambala"],localities:[],specializations:["Residential Sales"],propertyTypes:["APARTMENT"],intents:["SALE"],propertyCount:1,featured:false,verified:false,rera:false,yearsExperience:5,createdAt:"2026-01-01",updatedAt:"2026-01-01"};
  assert(matchesDealer(row,dealerQuery.parse({specialization:"Residential Sale"})));
  assert(matchesDealer(row,dealerQuery.parse({specialization:"Residential Sales"})));
  assert(!matchesDealer(row,dealerQuery.parse({specialization:"Industrial"})));
});

test("builder directory keeps namesakes, roles, publication, locations and tenant identities separate",{skip:process.env.RUN_BUSINESS_DIRECTORY_DB_CHECK!=="1"},async()=>{
  assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname));
  const marker="business-directory-test-"+Date.now(),rollback=new Error("ROLLBACK_BUSINESS_DIRECTORY"),before=await prisma.domainProfile.count();
  try{await prisma.$transaction(async tx=>{
    await tx.tenant.create({data:{id:marker,name:"Business directory fixture",isDemo:false}});
    await tx.tenant.create({data:{id:marker+"-other",name:"Other tenant fixture",isDemo:true}});
    const make=async(suffix:string,{tenant=marker,role="BUILDER",verification="NOT_SUBMITTED",specializations=["Residential"],city="Ambala",brand="Same Builders"}:{tenant?:string;role?:"BUILDER"|"DEALER";verification?:"NOT_SUBMITTED"|"VERIFIED"|"SUSPENDED"|"REJECTED";specializations?:string[];city?:string;brand?:string}={})=>{
      const user=await tx.user.create({data:{id:marker+suffix,tenantId:tenant,fullName:"Representative "+suffix,role}});
      const profile=await tx.domainProfile.create({data:{userId:user.id,role,verification,...(role==="BUILDER"?{builderProfile:{create:{brandName:brand,specializations,legalName:brand+" legal"}}}:{dealerProfile:{create:{agencyName:brand,specializations}}})}});
      const country=await tx.masterItem.upsert({where:{tenantId_kind_code:{tenantId:tenant,kind:"COUNTRY",code:"IN"}},create:{tenantId:tenant,kind:"COUNTRY",code:"IN",name:"India"},update:{}});
      const state=await tx.masterItem.upsert({where:{tenantId_kind_code:{tenantId:tenant,kind:"STATE",code:"HARYANA"}},create:{tenantId:tenant,kind:"STATE",code:"HARYANA",name:"Haryana",parentId:country.id},update:{}});
      const place=await tx.masterItem.upsert({where:{tenantId_kind_code:{tenantId:tenant,kind:"CITY",code:city.toUpperCase()}},create:{tenantId:tenant,kind:"CITY",code:city.toUpperCase(),name:city,parentId:state.id},update:{}});
      await tx.profileChoice.createMany({data:[{profileId:profile.id,field:"country",masterId:country.id},{profileId:profile.id,field:"state",masterId:state.id},{profileId:profile.id,field:"city",masterId:place.id}]});
      return {user,profile,country,state,place};
    };
    const one=await make("-one",{verification:"VERIFIED"}),two=await make("-two",{verification:"VERIFIED",city:"Panchkula",specializations:["Township Development"]});
    const projectOnly=await make("-project",{verification:"VERIFIED",specializations:["Mixed Use"],brand:"Project-only Builder"});
    const hidden=await make("-hidden",{verification:"SUSPENDED"}),rejected=await make("-rejected",{verification:"REJECTED"});
    await make("-private");await make("-dealer",{role:"DEALER",verification:"VERIFIED"});await make("-foreign",{tenant:marker+"-other",verification:"VERIFIED"});
    for(const builder of [one,hidden,rejected])for(let i=0;i<2;i++)await tx.workspaceItem.create({data:{tenantId:marker,ownerId:builder.user.id,collection:"PROPERTIES",title:"Published property",status:"PUBLISHED",publicAt:new Date(),data:{city:"Ambala",state:"Haryana",countryCode:"IN"}}});
    const item=await tx.workspaceItem.create({data:{tenantId:marker,ownerId:projectOnly.user.id,collection:"BUILDER_PROJECTS",title:"Public project",status:"PUBLISHED",publicAt:new Date(),data:{}}});
    await tx.builderProject.create({data:{id:item.id,tenantId:marker,reference:marker,slug:marker,builderProfileId:projectOnly.profile.id,name:item.title,publication:"PUBLISHED",moderation:"APPROVED",cityName:"Ambala",countryId:projectOnly.country.id,stateId:projectOnly.state.id}});
    await tx.workspaceItem.create({data:{tenantId:marker,ownerId:two.user.id,collection:"BUILDER_PROJECTS",title:"Private project",status:"DRAFT",data:{}}});
    const rows=await loadBuilderDirectory(marker,tx);
    assert.equal(rows.length,3);assert.equal(new Set(rows.map(row=>row.id)).size,3);
    assert.equal(rows.filter(row=>row.name==="Same Builders").length,2);
    assert.equal(rows.find(row=>row.id===one.user.id)?.count,2);assert.equal(rows.find(row=>row.id===projectOnly.user.id)?.projects,1);assert.equal(rows.find(row=>row.id===two.user.id)?.projects,0);
    assert.deepEqual(rows.filter(row=>matchesBuilder(row,builderQuery.parse({specialization:"Residential"}))).map(row=>row.id),[one.user.id]);
    assert.equal(rows.filter(row=>matchesBuilder(row,builderQuery.parse({specialization:"Mixed-use Development"}))).length,1);
    assert.deepEqual(rows.filter(row=>matchesBuilder(row,builderQuery.parse({nearCity:"Panchkula",nearState:"Haryana",nearCountry:"IN"}))).map(row=>row.id),[two.user.id]);
    assert.equal(rows.filter(row=>matchesBuilder(row,builderQuery.parse({q:"Same Builders"}))).length,2);
    assert.equal(rows.filter(row=>matchesBuilder(row,builderQuery.parse({verified:"1"}))).length,3);
    throw rollback;
  },{timeout:30000});}catch(error){if(error!==rollback)throw error;}
  assert.equal(await prisma.domainProfile.count(),before);assert.equal(await prisma.tenant.count({where:{id:{startsWith:marker}}}),0);
});
