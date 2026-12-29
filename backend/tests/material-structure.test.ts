import assert from "node:assert/strict";
import {test} from "node:test";
import {materialBrowseGroups,materialCategories,materialGroupForCategory} from "@the-property-pillar/contracts";
import {materialSearchQuery,searchMaterialDirectory,materialFilterFacets} from "../src/workspace/material-directory.js";
import {missingMaterialSpecifications,seedSpecifications} from "../src/materials/specifications.js";
import {assertDistinctMaterialCategory,reviewMaterialCategories} from "../src/materials/category-maintenance.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {catalogueRows,catalogueSelection} from "../src/profiles/catalogue.js";
import {collectionSchemas} from "../src/workspace/config.js";
import {prepareMaterialData} from "../src/workspace/material-matching.js";
import {syncMaterialProduct} from "../src/materials/product.js";
import {normaliseListingTaxonomy} from "../src/profiles/listing-taxonomy.js";

test("twelve material browsing groups preserve combined and distinct classifications",()=>{
 assert.equal(materialBrowseGroups.length,12);
 for(const category of materialCategories)assert(materialGroupForCategory(category.value)||["FABRICATION_MATERIALS","OTHER"].includes(category.value),category.value);
 assert.equal(materialGroupForCategory("BRICKS"),materialGroupForCategory("BRICKS_BLOCKS"));
 assert.equal(materialGroupForCategory("MARBLE"),materialGroupForCategory("GRANITE"));
 assert.equal(materialGroupForCategory("OTHER"),undefined);
 assert.equal(materialGroupForCategory("BESPOKE","TOOLS_SAFETY"),"TOOLS_SAFETY");
 assert.equal(materialSearchQuery.parse({category:"BRICKS"}).category,"BRICKS");
 assert.equal(collectionSchemas.materialProducts.parse({category:"BLOCKS"}).category,"BLOCKS");
 assert.equal(prepareMaterialData("materialProducts",{category:"DOORS"}).category,"DOORS");
 assert.equal(materialSearchQuery.safeParse({materialGroup:"UNKNOWN"}).success,false);
});
test("material price comparison requires one selling unit and a currency",()=>{
 for(const query of [{minPrice:1},{sort:"price-low",currency:"INR"},{maxPrice:10,currency:"INR",mUnit:["KG","BAG"]}])assert.equal(materialSearchQuery.safeParse(query).success,false);
 assert(materialSearchQuery.safeParse({sort:"price-low",currency:"INR",mUnit:"BAG"}).success);
 assert(materialSearchQuery.safeParse({mPricing:"ON_REQUEST"}).success);
});
test("specifications reuse historical names and add optional category-specific attributes",()=>{
 assert(missingMaterialSpecifications("PLYWOOD_BOARDS",[]).some(([name])=>name==="Thickness"));
 assert(missingMaterialSpecifications("TILES",[]).some(([name])=>name==="Coverage per box"));
 assert(!missingMaterialSpecifications("TILES",[{name:"Dimensions"}]).some(([name])=>name==="Size"));
 assert(!missingMaterialSpecifications("PAINTS",[{name:"Volume"}]).some(([name])=>name==="Pack size"));
 assert(!missingMaterialSpecifications("STEEL_PIPES",[{name:"Pressure rating"}]).some(([name])=>name==="Pressure class"));
});
test("category similarity review is read-only and does not conflate bricks with blocks",async()=>{
 const rows=[{id:"bricks",code:"BRICKS",name:"Bricks"},{id:"combined",code:"BRICKS_BLOCKS",name:"Bricks and blocks"}];
 const database={masterItem:{findMany:async()=>rows}} as any;
 await assertDistinctMaterialCategory(database,"tenant","BLOCKS","Blocks");
 await assert.rejects(assertDistinctMaterialCategory(database,"tenant","BRICKS","Bricks"));
 assert.equal((await reviewMaterialCategories(database,"tenant"))[0]?.requiresProductReview,true);
});
test("material group search, stable IDs, stock/privacy and additive specifications on local rollback fixtures",{skip:process.env.RUN_MATERIAL_STRUCTURE_CHECK!=="1"},async()=>{
 assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname));
 const rollback=new Error("ROLLBACK_MATERIAL_STRUCTURE_CHECK");
 await assert.rejects(prisma.$transaction(async tx=>{
  const tenant=await tx.tenant.create({data:{name:"Section 11 rollback fixture",masterCatalogVersion:10}});
  const vendor=await tx.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Fixture supplier"}});
  const categories=await Promise.all(["BRICKS","BLOCKS","BRICKS_BLOCKS","CEMENT","PLYWOOD_BOARDS","OTHER"].map(code=>tx.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_CATEGORY",code,name:code}})));
  const bag=await tx.masterItem.create({data:{tenantId:tenant.id,kind:"MATERIAL_UNIT",code:"BAG",name:"Bag"}});
  for(const [index,category] of categories.entries()){
   const row=await tx.workspaceItem.create({data:{tenantId:tenant.id,ownerId:vendor.id,collection:"MATERIAL_PRODUCTS",title:category.code,status:"PUBLISHED",publicAt:new Date(),data:{category:category.code,unit:"BAG",pricingType:index%2?"ON_REQUEST":"FIXED",indicativePrice:200,currency:"INR"}}});
   await tx.materialProduct.create({data:{id:row.id,tenantId:tenant.id,categoryId:category.id,unitId:bag.id}});
  }
  const original=await tx.materialProduct.findMany({where:{tenantId:tenant.id},orderBy:{id:"asc"}});
  const dictionary=await catalogueRows(tenant.id,["MATERIAL_CATEGORY"],{},tx);
  assert(!dictionary.find(row=>row.code==="BRICKS_BLOCKS")!.aliases.includes("Bricks"));
  assert.equal((await catalogueSelection(tenant.id,"MATERIAL_CATEGORY","BRICKS",{},tx))?.id,categories[0]!.id);
  const definitions=await tx.productSpecificationDefinition.create({data:{tenantId:tenant.id,categoryId:categories[4]!.id,name:"Dimensions",fieldType:"TEXT",active:false}});
  await seedSpecifications(tx,tenant.id);const count=await tx.productSpecificationDefinition.count({where:{tenantId:tenant.id}});
  await seedSpecifications(tx,tenant.id);assert.equal(await tx.productSpecificationDefinition.count({where:{tenantId:tenant.id}}),count);
  assert.deepEqual(await tx.productSpecificationDefinition.findUnique({where:{id:definitions.id}}),definitions);
  assert.equal(await tx.productSpecificationDefinition.count({where:{tenantId:tenant.id,required:true}}),0);
  assert.deepEqual(await tx.materialProduct.findMany({where:{tenantId:tenant.id},orderBy:{id:"asc"}}),original);
  const legacy=await tx.workspaceItem.findFirstOrThrow({where:{id:original.find(row=>row.categoryId===categories[3]!.id)!.id}});
  const historical={...legacy,data:{...(legacy.data as Record<string,unknown>),category:"Historical cement and concrete label"}};
  await syncMaterialProduct(tx,{...historical,title:"Unrelated draft title edit"},false,historical);
  assert.equal((await tx.materialProduct.findUniqueOrThrow({where:{id:legacy.id}})).categoryId,categories[3]!.id);
  await assert.rejects(syncMaterialProduct(tx,{...historical,data:{...(historical.data as Record<string,unknown>),category:"Unknown changed classification"}},false,historical));
  // Discovery normally uses the shared database client; inject only its transaction
  // entry points so the entire integration fixture rolls back, including reads.
  const raw=prisma.$queryRaw,transaction=prisma.$transaction,masterFind=prisma.masterItem.findMany,defFind=prisma.productSpecificationDefinition.findMany;
  prisma.$queryRaw=tx.$queryRaw.bind(tx) as typeof raw;
  prisma.$transaction=((queries:Promise<unknown>[])=>Promise.all(queries)) as typeof transaction;
  prisma.masterItem.findMany=tx.masterItem.findMany.bind(tx.masterItem);
  prisma.productSpecificationDefinition.findMany=tx.productSpecificationDefinition.findMany.bind(tx.productSpecificationDefinition);
  try{
   const historicalData={category:"Bricks"};await normaliseListingTaxonomy(tenant.id,"materialProducts",historicalData,historicalData);assert.equal(historicalData.category,"Bricks");
   await assert.rejects(normaliseListingTaxonomy(tenant.id,"materialProducts",{category:"AAC blocks"}));
   const search=(query:Record<string,unknown>)=>searchMaterialDirectory(tenant.id,materialSearchQuery.parse(query));
   assert.equal((await search({materialGroup:"MASONRY_PAVING"})).total,3);
   assert.equal((await search({category:categories[0]!.id})).total,1);
   assert.equal((await search({category:"BLOCKS"})).items[0]?.title,"BLOCKS");
   assert.equal((await search({mPricing:"ON_REQUEST"})).total,3);
   const sorted=await search({sort:"price-low",currency:"INR",mUnit:bag.id});assert.equal(sorted.total,6);
   assert.equal((sorted.items.at(-1)?.data as Record<string,unknown>).pricingType,"ON_REQUEST");
   assert.equal((await materialFilterFacets(tenant.id,materialSearchQuery.parse({materialGroup:"MASONRY_PAVING"}))).stats.total,3);
  }finally{prisma.$queryRaw=raw;prisma.$transaction=transaction;prisma.masterItem.findMany=masterFind;prisma.productSpecificationDefinition.findMany=defFind;}
  throw rollback;
 },{timeout:60000}),error=>error===rollback);
});
