import {test} from "node:test";
import assert from "node:assert/strict";
import {finiteValue,isCalendarDate,formatCompactPrice,expandPriceAmount,priceAmountMetadata,propertyCompletion,type PriceUnit} from "@the-property-pillar/contracts";
import {cost} from "../src/features/marketplace/listing-price";
import {jobFacts} from "../src/features/jobs/job-facts";
import type {Listing} from "../src/features/marketplace/directory";

test("numeric display rejects coercion artefacts while preserving real zero, decimal amounts and units",()=>{
  for(const value of [null,undefined,""," ",true,false,{},[],NaN,Infinity,"Infinity","NaN","0xff"])assert.equal(finiteValue(value),undefined,String(value));
  assert.equal(finiteValue(0),0);assert.equal(finiteValue("0"),0);assert.equal(finiteValue("1.5"),1.5);
  assert.equal(formatCompactPrice(0),"₹0");assert.equal(formatCompactPrice(15000000),"₹1.5 Cr");
  for(const value of [true,false," ",Infinity,NaN])assert.equal(formatCompactPrice(value),"");
  assert.equal(formatCompactPrice(50,""),"");assert.equal(expandPriceAmount("1.5","CRORE"),"15000000");
  assert.equal(expandPriceAmount(1,"UNKNOWN" as PriceUnit),"");assert.equal(expandPriceAmount("","LAKH"),"");
  assert.equal(priceAmountMetadata({price:false}).priceAmount,null);assert.equal(priceAmountMetadata({price:0}).priceAmount,0);
});

test("pricing modes and explicit currencies remain distinct; malformed legacy metadata never crashes",()=>{
  assert.equal(cost({data:{priceMode:"ON_REQUEST",price:NaN}},"en"),"Price on request");
  assert.equal(cost({data:{price:15000000,maxPrice:25000000,currency:"INR",priceMode:"RANGE"}},"en"),"₹1.5 Cr – ₹2.5 Cr");
  assert.equal(cost({data:{price:15,maxPrice:10,currency:"INR",priceMode:"RANGE"}},"en"),"");
  assert.equal(cost({data:{priceAmount:1.5,priceUnit:"UNKNOWN",currency:"INR"}},"en"),"");
  for(const currency of ["","XYZ",null,0]){if(currency===null)continue;assert.equal(cost({data:{price:25,currency}},"en"),"");}
  assert.equal(cost({data:{price:25,currency:"USD"}},"en"),"$25");
  assert.match(cost({data:{price:2500,currency:"INR",listingIntent:"LEASE",priceFrequency:"Quarterly",rentalUnit:"Per Room"}},"en"),/quarter \/ room$/);
});

test("job facts retain fresher/zero bounds and hide invalid ranges, experience and internal enum text",()=>{
  const listing=(data:Record<string,unknown>)=>({id:"fixture",title:"Site engineer",status:"PUBLISHED",data} as Listing);
  const valid=jobFacts(listing({salaryMin:0,salaryMax:10000,currency:"INR",experienceYears:0,employmentType:"FULL_TIME",workMode:"ON_SITE"}),"en");
  assert.equal(valid.experience,"Fresher");assert.match(valid.salary,/₹0/);assert.equal(valid.employment,"Full-time");assert.equal(valid.mode,"On-site");
  for(const experienceYears of [NaN,Infinity,-1,81])assert.equal(jobFacts(listing({experienceYears}),"en").experience,"Not specified");
  assert.equal(jobFacts(listing({salaryMin:100,salaryMax:50,currency:"INR"}),"en").salary,"Not disclosed");
  assert.equal(jobFacts(listing({salaryMin:50,currency:""}),"en").salary,"Not disclosed");
  assert.equal(jobFacts(listing({employmentType:"PRIVATE_INTERNAL_ENUM",workMode:"UNSUPPORTED"}),"en").employment,"");
});

test("calendar dates reject rollover dates and frontend completion rejects non-finite or boolean prices",()=>{
  assert(isCalendarDate("2028-02-29"));for(const value of ["2027-02-29","2026-02-30","2026-13-01","tomorrow",null])assert(!isCalendarDate(value));
  const base={listingIntent:"SALE",propertyCategory:"PLOT_LAND",propertyType:"RESIDENTIAL_PLOT",priceMode:"FIXED",areaValue:100,areaUnit:"SQFT"};
  for(const price of [Infinity,"Infinity",NaN,true])assert(propertyCompletion("A property","a".repeat(60),{...base,price}).missing.includes("price"));
  assert(!propertyCompletion("A property","a".repeat(60),{...base,price:"1.5"}).missing.includes("price"));
});
