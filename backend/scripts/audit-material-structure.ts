import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";

assert(["localhost","127.0.0.1","::1"].includes(new URL(env.DATABASE_URL).hostname),"Local database only");
try {
 const [masters,products,listings,definitions,choices,requests]=await Promise.all([
  prisma.masterItem.findMany({where:{kind:{in:["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY","MATERIAL_UNIT"]}},orderBy:{id:"asc"}}),
  prisma.materialProduct.findMany({orderBy:{id:"asc"},include:{media:{orderBy:{id:"asc"}},areas:{orderBy:{placeId:"asc"}},specifications:{orderBy:{definitionId:"asc"}}}}),
  prisma.workspaceItem.findMany({where:{collection:{in:["MATERIAL_PRODUCTS","MATERIAL_RFQS","MATERIAL_QUOTES"]}},orderBy:{id:"asc"}}),
  prisma.productSpecificationDefinition.findMany({orderBy:{id:"asc"}}),
  prisma.profileChoice.findMany({where:{master:{kind:{in:["MATERIAL_CATEGORY","MATERIAL_SUBCATEGORY","MATERIAL_UNIT"]}}},orderBy:[{profileId:"asc"},{field:"asc"},{masterId:"asc"}]}),
  prisma.materialRFQItem.findMany({orderBy:{id:"asc"}}),
 ]);
 const current=JSON.parse(JSON.stringify({masters,products,listings,definitions,choices,requests}));
 const path="tmp/material-structure-before.json";
 if(process.argv.includes("--verify")){
  const original=JSON.parse(await readFile(path,"utf8"));
  for(const kind of ["masters","products","listings","definitions","requests"] as const){
   for(const row of original[kind])assert.deepEqual(current[kind].find((entry:{id:string})=>entry.id===row.id),row,`Original ${kind} record changed: ${row.id}`);
   if(!["masters","definitions"].includes(kind))assert.equal(current[kind].length,original[kind].length);
  }
  assert.deepEqual(current.choices,original.choices);
  console.log(`PASS original ${products.length} products, ${listings.length} workspace records, ${original.masters.length} masters, ${original.definitions.length} definitions and all supplier/category/enquiry links unchanged.`);
 }else{
  // Fail instead of replacing the original baseline on repeat runs.
  await writeFile(path,JSON.stringify(current),{flag:"wx"});
  const publicRows=listings.filter(row=>row.collection==="MATERIAL_PRODUCTS"&&row.publicAt&&["PUBLISHED","OUT_OF_STOCK"].includes(row.status));
  const categoryRows=masters.filter(row=>row.kind==="MATERIAL_CATEGORY");
  const report={scope:"local database only",products:products.length,publicProducts:publicRows.length,suppliers:new Set(products.map(row=>row.vendorProfileId).filter(Boolean)).size,
   priceModes:publicRows.reduce((counts,row)=>{const d=row.data as Record<string,unknown>;const mode=String(d.pricingType||(typeof d.indicativePrice==="number"?"FIXED":"ON_REQUEST"));counts[mode]=(counts[mode]??0)+1;return counts;},{} as Record<string,number>),
   categories:categoryRows.map(row=>({id:row.id,code:row.code,name:row.name,active:row.active,products:products.filter(p=>p.categoryId===row.id).length,definitions:definitions.filter(d=>d.categoryId===row.id).map(d=>({id:d.id,name:d.name,type:d.fieldType,unit:d.unit})),samples:products.filter(p=>p.categoryId===row.id).slice(0,4).map(p=>({id:p.id,title:listings.find(w=>w.id===p.id)?.title,subcategory:p.subcategoryId,brand:p.brand,model:p.model}))})),
   missingCategoryLinks:products.filter(row=>!row.categoryId).length,missingSupplierLinks:products.filter(row=>!row.vendorProfileId).length,
   workspaceCategoryLabels:[...new Set(publicRows.map(row=>String((row.data as Record<string,unknown>).category??"")))].sort(),
  };
  await writeFile("tmp/material-structure-audit.json",JSON.stringify(report,null,2));
  console.log(JSON.stringify({...report,categories:report.categories.map(({definitions,samples,...row})=>({...row,specificationCount:definitions.length,samples}))},null,2));
 }
}finally{await prisma.$disconnect();}
