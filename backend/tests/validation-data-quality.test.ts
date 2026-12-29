import {test} from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import {app} from "../src/app.js";
import {collectionSchemas,imageUrl} from "../src/workspace/config.js";
import {jobAcceptsApplications,validateCollectionConsistency} from "../src/workspace/validation.js";
import {listingCurrency,applyCatalogLocation} from "../src/workspace/listing-geography.js";
import {basic,configuration,inventoryQuery} from "../src/projects/validation.js";
import {dates} from "../src/projects/service.js";
import {reviewDataQuality} from "../src/data-quality/review.js";
import {resumeExtension,isResumePath} from "../src/uploads/resumes.js";

test("schema checks preserve optional drafts and meaningful zeroes while rejecting invalid numbers/currencies/units",()=>{
  assert.doesNotThrow(()=>collectionSchemas.properties.parse({}));
  assert.doesNotThrow(()=>collectionSchemas.jobs.parse({salaryMin:0,salaryMax:0,experienceYears:0}));
  for(const value of [Infinity,NaN,-1])assert(!collectionSchemas.jobs.safeParse({salaryMin:value}).success);
  assert(!collectionSchemas.properties.safeParse({areaUnit:"MADE_UP_UNIT"}).success);
  assert(!collectionSchemas.materialProducts.safeParse({minimumOrderQuantity:-1}).success);
  assert(!listingCurrency.safeParse("").success);assert(!listingCurrency.safeParse("XYZ").success);assert.equal(listingCurrency.parse(" usd "),"USD");
  assert(!basic.safeParse({startingPrice:Infinity}).success);assert(!configuration.safeParse({name:"Incomplete configuration"}).success);
  assert.throws(()=>validateCollectionConsistency("jobs",{salaryMin:20,salaryMax:10}));
  assert.throws(()=>dates({launch:"2026-12-20",possession:"2026-01-01"}));
  assert.throws(()=>applyCatalogLocation({placeCityId:"999999999999",countryCode:"IN"}));
  for(const data of [{minPrice:"Infinity"},{maxPrice:"NaN"},{currency:"XYZ"},{minPrice:"20",maxPrice:"10"}])assert(!inventoryQuery.safeParse(data).success);
  assert.equal(inventoryQuery.parse({minPrice:"0"}).minPrice,0);
  assert.equal(inventoryQuery.parse({maxPrice:" "}).maxPrice,undefined);
});

test("invalid calendar deadlines cannot enable applications; future/current dates and absent optional deadline remain valid",()=>{
  assert(jobAcceptsApplications({}));assert(jobAcceptsApplications({applicationDeadline:new Date().toISOString().slice(0,10)}));
  assert(jobAcceptsApplications({applicationDeadline:"2099-01-01"}));
  for(const value of ["tomorrow","2099-02-30","2099-13-01","",42,"2000-01-01"])assert(!jobAcceptsApplications({applicationDeadline:value}));
});

test("read-only audit separates ambiguous brands/cities and category evidence without mutating or merging records",()=>{
  const master=(id:string,kind:string,name:string,parentId:string|null=null)=>({id,tenantId:"t",kind,code:id.toUpperCase(),name,parentId,active:true});
  const masters=[master("in","COUNTRY","India"),master("state1","STATE","Region one","in"),master("state2","STATE","Region two","in"),master("city1","CITY","Same city","state1"),master("city2","CITY","Same city","state2"),master("brand1","BRAND","Ambuja"),master("brand2","BRAND","ambhuja"),master("cat1","MATERIAL_CATEGORY","Cement"),master("cat2","MATERIAL_CATEGORY","Paints"),master("sub","MATERIAL_SUBCATEGORY","OPC","cat1"),master("orphan","PROPERTY_TYPE","Unknown","missing")];
  const products=[{id:"product",tenantId:"t",categoryId:"cat2",subcategoryId:"sub",unitId:null,brand:"Ambuja"}];
  masters.push(master("city3","CITY","Same citi","state1"),master("cat3","MATERIAL_CATEGORY","Paint"),master("opc","MATERIAL_SUBCATEGORY","OPC cement","cat1"),master("ppc","MATERIAL_SUBCATEGORY","PPC cement","cat1"));
  const listings=[{id:"product",tenantId:"t",collection:"MATERIAL_PRODUCTS",status:"DRAFT",data:{category:"CAT1",indicativePrice:5,currency:"INR"}}];
  const before=JSON.stringify({masters,products,listings}),issues=reviewDataQuality(masters,listings,products);
  assert(issues.some(row=>row.kind==="AMBIGUOUS_BRAND"&&row.labels.includes("ambhuja")));
  assert(issues.some(row=>row.kind==="AMBIGUOUS_CITY_NAME"&&row.recordIds.includes("city2")));
  assert(issues.some(row=>row.kind==="INVALID_MASTER_PARENT"));assert(issues.some(row=>row.kind==="PRODUCT_CATEGORY_PARENT_MISMATCH"));
  assert(issues.some(row=>row.kind==="ALTERNATIVE_LOCATION_SPELLING"));assert(issues.some(row=>row.kind==="CATEGORY_SPELLING_CANDIDATE"));
  assert(!issues.some(row=>row.kind==="CATEGORY_SPELLING_CANDIDATE"&&row.recordIds.includes("opc")),"Distinct cement types are not spelling mistakes");
  assert(issues.some(row=>row.kind==="PRODUCT_LEGACY_CATEGORY_MISMATCH"));assert.equal(JSON.stringify({masters,products,listings}),before);
});

test("upload validators reject disguised or unsafe references without writing files",async()=>{
  assert(!imageUrl.safeParse("javascript:alert(1)").success);assert(!isResumePath("/api/v1/uploads/resumes/../../secret.pdf"));
  assert.equal(await resumeExtension(Buffer.from("This is not a PDF or Word document")),null);
});

test("public search rejects inverted area/price bounds, invalid units and non-finite query values",async()=>{
  for(const query of [{minArea:"100",maxArea:"10"},{minPrice:"100",maxPrice:"10"},{minPrice:"Infinity"},{maxArea:"NaN"},{unit:"UNKNOWN"}])
    await request(app).get("/api/v1/public/properties/search").query(query).expect(422);
  await request(app).get("/api/v1/profiles/masters/private/review").expect(401);
});
