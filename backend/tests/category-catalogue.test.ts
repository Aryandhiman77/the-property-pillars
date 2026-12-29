import {test} from "node:test";
import assert from "node:assert/strict";
import {catalogueMatches,catalogueSupports,catalogueSemantics,catalogueModules} from "@the-property-pillar/contracts";
import {catalogueMetadataInput} from "../src/profiles/catalogue-metadata.js";
import {catalogueRows,catalogueSelection,catalogueSearchValues} from "../src/profiles/catalogue.js";
import {prisma} from "../src/database/prisma.js";

test("catalogue metadata distinguishes classifications from attributes, roles and statuses",()=>{
 assert.equal(catalogueSemantics.PROPERTY_TYPE,"productType");assert.equal(catalogueSemantics.TRADE,"skill");assert.equal(catalogueSemantics.PROFESSIONAL_SUBCATEGORY,"specialisation");
 assert.deepEqual(catalogueModules.materials,["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY"]);
 assert(!catalogueMetadataInput.safeParse({roles:["VENDOR"],verification:"VERIFIED"}).success);
 assert(!catalogueMetadataInput.safeParse({applicableFilters:["executeAnything"]}).success);
 assert(!catalogueMetadataInput.safeParse({icon:"<svg onload=bad>"}).success);
 assert(!catalogueMetadataInput.safeParse({slug:"../../bad"}).success);
 assert(!catalogueMetadataInput.safeParse({supportedCountries:["India"]}).success);
 assert(catalogueMetadataInput.safeParse({slug:"cement",aliases:["Old cement"],supportedCountries:["IN"],supportedPurposes:["SUPPLY"],translations:{hi:{name:"सीमेंट"}}}).success);
});
test("IDs, codes, aliases and translated labels resolve without changing identity",()=>{
 const row={id:"stable-1",code:"CEMENT",name:"Cement",slug:"cement",aliases:["Old cement"],translations:{hi:{name:"सीमेंट"}}};
 for(const key of ["stable-1","CEMENT","cement","Old cement","सीमेंट"])assert(catalogueMatches(row,key));
 assert(!catalogueMatches(row,"Paint"));assert(catalogueSupports({},"IN","SALE"));
 assert(!catalogueSupports({supportedCountries:["IN"]},"US"));assert(!catalogueSupports({supportedPurposes:["SUPPLY"]},"IN","SALE"));
});
test("real dictionary hierarchy, metadata and tenant isolation preserve stable IDs",{skip:process.env.RUN_CATEGORY_CATALOGUE_DB_CHECK!=="1"},async()=>{
 const target=new URL(process.env.DATABASE_URL!);assert(["localhost","127.0.0.1","::1"].includes(target.hostname),"Fixture checks require the local database");
 const marker="catalogue-test-"+Date.now(),rollback=new Error("ROLLBACK_CATEGORY_FIXTURE"),before=await prisma.masterItem.count();
 try{await prisma.$transaction(async tx=>{
  const own=await tx.tenant.create({data:{id:marker,name:"Catalogue regression fixture",isDemo:true,masterCatalogVersion:10}}),foreign=await tx.tenant.create({data:{id:marker+"-other",name:"Other fixture",isDemo:true}});
  const root=await tx.masterItem.create({data:{tenantId:own.id,kind:"MATERIAL_CATEGORY",code:"TEST_CEMENT",name:"Test cement",catalogue:{slug:"test-cement",aliases:["Old cement"],supportedCountries:["IN"],supportedPurposes:["SUPPLY"],translations:{hi:{name:"परीक्षण सीमेंट"}}}}});
  const child=await tx.masterItem.create({data:{tenantId:own.id,kind:"MATERIAL_SUBCATEGORY",code:"TEST_OPC",name:"Test OPC",parentId:root.id}});
  const inactive=await tx.masterItem.create({data:{tenantId:own.id,kind:"MATERIAL_CATEGORY",code:"INACTIVE",name:"Inactive",active:false}});
  await tx.masterItem.create({data:{tenantId:own.id,kind:"MATERIAL_SUBCATEGORY",code:"HIDDEN_CHILD",name:"Hidden child",parentId:inactive.id}});
  const other=await tx.masterItem.create({data:{tenantId:foreign.id,kind:"MATERIAL_CATEGORY",code:"TEST_CEMENT",name:"Other tenant"}});
  const listed=await catalogueRows(own.id,["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY"],{country:"IN",purpose:"SUPPLY",locale:"hi"},tx);
  assert.deepEqual(listed.map(row=>row.id).sort(),[root.id,child.id].sort());assert(!listed.some(row=>row.id===other.id));
  assert.equal(listed.find(row=>row.id===root.id)?.label,"परीक्षण सीमेंट");
  assert.equal((await catalogueSelection(own.id,"MATERIAL_CATEGORY","Old cement",{},tx))?.id,root.id);
  assert.equal((await catalogueSelection(own.id,"MATERIAL_CATEGORY","परीक्षण सीमेंट",{},tx))?.id,root.id);
  assert.equal((await catalogueSelection(own.id,"MATERIAL_CATEGORY","TEST_CEMENT",{country:"US"},tx)),null);
  assert.equal((await catalogueSelection(own.id,"MATERIAL_SUBCATEGORY",child.id,{country:"US"},tx)),null);
  assert((await catalogueSearchValues(own.id,"MATERIAL_CATEGORY",[root.id],tx)).includes("TEST_CEMENT"));
  await tx.masterItem.update({where:{id:root.id},data:{name:"Renamed cement",catalogue:{aliases:["Old cement","Test cement"],slug:"renamed-cement"}}});
  assert.equal((await catalogueSelection(own.id,"MATERIAL_CATEGORY","Test cement",{},tx))?.id,root.id);
  assert.equal((await tx.masterItem.findUniqueOrThrow({where:{id:child.id}})).parentId,root.id);
  const residential=await tx.masterItem.create({data:{tenantId:own.id,kind:"PROPERTY_CATEGORY",code:"RESIDENTIAL",name:"Residential"}});
  const apartment=await tx.masterItem.create({data:{tenantId:own.id,kind:"PROPERTY_TYPE",code:"APARTMENT",name:"Apartment / Flat",parentId:residential.id}}),flat=await tx.masterItem.create({data:{tenantId:own.id,kind:"PROPERTY_TYPE",code:"FLAT",name:"Apartment / Flat",parentId:residential.id}});
  assert.equal((await catalogueSelection(own.id,"PROPERTY_TYPE","Apartment / Flat",{},tx))?.id,apartment.id);
  assert.equal((await catalogueSelection(own.id,"PROPERTY_TYPE",flat.id,{},tx))?.id,flat.id,"Legacy FK identity remains intact");
  throw rollback;
 },{timeout:30000});}catch(error){if(error!==rollback)throw error;}
 assert.equal(await prisma.masterItem.count(),before);assert.equal(await prisma.tenant.count({where:{id:{startsWith:marker}}}),0);
});
