import {test} from "node:test";
import assert from "node:assert/strict";
import {propertyFieldApplies,propertyFamily,residentialSearch,propertyRequiredFields,propertyComparisonContext,propertyPaymentFrequencies} from "@the-property-pillar/contracts";
import {propertyPriceFilters} from "../src/workspace/property-price-filters.js";
import {prisma} from "../src/database/prisma.js";
import {collectionSchemas} from "../src/workspace/config.js";
import {cost} from "../../frontend/src/features/marketplace/listing-price.js";

test("land visibility hides legacy residential facts without changing stored values",()=>{
 const data=Object.freeze({propertyCategory:"PLOT_LAND",propertyType:"RESIDENTIAL_PLOT",bathrooms:0,totalFloors:18,bedrooms:0,furnishing:"FULLY_FURNISHED",areaValue:2250,areaUnit:"SQFT"});const before=JSON.stringify(data);
 for(const key of ["bedrooms","bathrooms","balconies","furnishing","floorNumber","totalFloors","carpetArea","superBuiltUpArea"])assert(!propertyFieldApplies(key,data),key);
 for(const key of ["plotArea","plotLength","plotWidth","roadWidth","facing","boundary","landUse","ownershipDetails","availableUtilities","approvalInformation"])assert(propertyFieldApplies(key,data),key);
 assert.equal(JSON.stringify(data),before);assert(!residentialSearch({browseGroup:"PLOT_LAND",bedrooms:"2"}));
});
test("commercial, industrial and residential rules distinguish legacy warehouse parents",()=>{
 const office={propertyCategory:"COMMERCIAL",propertyType:"OFFICE"},warehouse={...office,propertyType:"WAREHOUSE"},home={propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT"};
 assert.equal(propertyFamily(warehouse),"industrial");assert(!propertyFieldApplies("bedrooms",office));assert(propertyFieldApplies("bathrooms",office));assert(propertyFieldApplies("seatingCapacity",office));
 assert(propertyFieldApplies("ceilingHeight",warehouse));assert(propertyFieldApplies("powerLoad",warehouse));assert(!propertyFieldApplies("furnishing",warehouse));assert(!propertyFieldApplies("bathrooms",warehouse));
 for(const key of ["configuration","bedrooms","bathrooms","balconies","carpetArea","builtUpArea","superBuiltUpArea","furnishing","floorNumber","totalFloors","parking","buildingAge","constructionStatus","possessionDate","price"])assert(propertyFieldApplies(key,home),key);
 assert(!residentialSearch({browseGroup:"COMMERCIAL"}));assert(!residentialSearch({types:"WAREHOUSE,FACTORY"}));assert(residentialSearch({types:"APARTMENT,OFFICE"}));
});
test("PG fields stay optional and every existing payment frequency survives schema parsing",()=>{
 const base={propertyCategory:"RESIDENTIAL",propertyType:"PAYING_GUEST",listingIntent:"RENT",priceMode:"ON_REQUEST"};
 assert(!propertyRequiredFields(base).includes("bedrooms"));assert.doesNotThrow(()=>collectionSchemas.properties.parse(base));
 for(const priceFrequency of propertyPaymentFrequencies){const data={...base,priceFrequency,availableBeds:2,foodAvailability:"Included",wifi:"Included",laundry:"Available separately",housekeeping:"Included",attachedBathroom:"Yes",moveInDate:"2027-02-01"};const parsed=collectionSchemas.properties.parse(data) as Record<string,unknown>;assert.equal(parsed.priceFrequency,priceFrequency);assert.equal(parsed.availableBeds,2);assert.equal(parsed.wifi,"Included");}
 assert(!propertyFieldApplies("availableBeds",{...base,listingIntent:"SALE",offeringScope:"Entire property"}));
});
test("all price modes render without inventing zero prices or losing rent units",()=>{
 assert.equal(cost({data:{price:0,currency:"INR"}},"en"),"");assert.equal(cost({data:{currency:"INR"}},"en"),"");assert.equal(cost({data:{price:0,priceMode:"ON_REQUEST"}},"en"),"Price on request");
 assert.match(cost({data:{price:1000,currency:"INR",priceMode:"FIXED"}},"en"),/1/);
 assert.match(cost({data:{price:1000,currency:"INR",priceMode:"NEGOTIABLE"}},"en"),/Negotiable/);
 assert.match(cost({data:{price:1000,currency:"INR",priceMode:"STARTING_FROM"}},"en"),/^From/);
 assert.match(cost({data:{price:1000,maxPrice:2000,currency:"INR",priceMode:"RANGE",listingIntent:"RENT",priceFrequency:"Monthly",rentalUnit:"Per Bed"}},"en"),/month.*bed/);
 assert.equal(cost({data:{price:1000,currency:"INR",priceMode:"RANGE"}},"en"),"");
 assert.equal(propertyComparisonContext({minPrice:1000})?.intent,"SALE");assert.equal(propertyComparisonContext({intent:"RENT",sort:"price-low"})?.priceFrequency,"Monthly");
});
test("PostgreSQL price comparisons separate purpose, currency, period and rental basis",{skip:process.env.RUN_DYNAMIC_PROPERTY_DB_CHECK!=="1"},async()=>{
 assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname));const marker="dynamic-property-test-"+Date.now(),rollback=new Error("ROLLBACK_DYNAMIC_PROPERTY"),before=await prisma.workspaceItem.count();
 try{await prisma.$transaction(async tx=>{
  await tx.tenant.create({data:{id:marker,name:"Dynamic property fixture",isDemo:true}});
  const owner=await tx.user.create({data:{tenantId:marker,fullName:"Pricing fixture",role:"OWNER"}});
  const rows=[{id:"sale",listingIntent:"SALE"},{id:"legacy",listingIntent:"SALE"},{id:"usd",listingIntent:"SALE",currency:"USD"},{id:"monthly",listingIntent:"RENT",priceFrequency:"Monthly"},{id:"weekly",listingIntent:"RENT",priceFrequency:"Weekly"},{id:"bed",listingIntent:"RENT",priceFrequency:"Monthly",rentalUnit:"Per Bed"},{id:"room",listingIntent:"RENT",priceFrequency:"Monthly",rentalUnit:"Per Room"},{id:"request",listingIntent:"SALE",priceMode:"ON_REQUEST"},{id:"pgunknown",listingIntent:"RENT",priceFrequency:"Monthly",propertyType:"Co-living"},{id:"pgwhole",listingIntent:"RENT",priceFrequency:"Monthly",propertyType:"PAYING_GUEST",offeringScope:"Entire property"},{id:"zero",listingIntent:"SALE",price:0}];
  for(const row of rows){const data={price:1000,currency:"INR",...row},id=marker+"-"+row.id;await tx.workspaceItem.create({data:{id,tenantId:marker,ownerId:owner.id,collection:"PROPERTIES",title:row.id,status:"PUBLISHED",publicAt:new Date(),data}});await tx.property.create({data:{id,tenantId:marker,title:row.id,addressVisibility:"LOCALITY_ONLY",moderationState:"APPROVED",publicationState:"PUBLISHED",availability:"AVAILABLE",price:data.price,currency:data.currency,transactionType:data.listingIntent}});}
  const matches=async(query:Record<string,unknown>)=>(await tx.workspaceItem.findMany({where:{tenantId:marker,AND:propertyPriceFilters(query)},select:{title:true}})).map(row=>row.title).sort();
  assert.deepEqual(await matches({minPrice:500,currency:"INR"}),["legacy","sale"]);
  assert.deepEqual(await matches({intent:"SALE",minPrice:500,currency:"USD"}),["usd"]);
  assert.deepEqual(await matches({intent:"RENT",sort:"price-low",currency:"INR"}),["monthly","pgwhole"]);
  assert.deepEqual(await matches({intent:"RENT",sort:"price-low",currency:"INR",priceFrequency:"Weekly"}),["weekly"]);
  assert.deepEqual(await matches({intent:"RENT",sort:"price-low",currency:"INR",priceBasis:"BED"}),["bed"]);
  assert.deepEqual(await matches({intent:"RENT",sort:"price-low",currency:"INR",priceBasis:"ROOM"}),["room"]);
  throw rollback;
 },{timeout:30000});}catch(error){if(error!==rollback)throw error;}
 assert.equal(await prisma.workspaceItem.count(),before);assert.equal(await prisma.tenant.count({where:{id:marker}}),0);
});
