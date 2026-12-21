import {test} from "node:test";
import assert from "node:assert/strict";
import {expandPriceAmount,formatCompactPrice,priceAmountMetadata,priceParts} from "@the-property-pillar/contracts";
import {compactPropertyPrice,cost} from "../src/features/marketplace/listing-price";
test("amount and magnitude convert without entering zero-filled prices",()=>{
 assert.equal(expandPriceAmount("1.5","CRORE"),"15000000");assert.equal(expandPriceAmount("75","LAKH"),"7500000");
 assert.equal(expandPriceAmount("0.125","CRORE"),"1250000");assert.equal(expandPriceAmount("","LAKH"),"");
 assert.deepEqual(priceParts(15000000,"INR"),{amount:1.5,unit:"CRORE"});assert.deepEqual(priceParts(7500000,"INR"),{amount:75,unit:"LAKH"});
 assert.equal(formatCompactPrice(2500000,"USD"),"$2.5 M");
});
test("properties and project ranges use the same compact format",()=>{
 assert.equal(compactPropertyPrice({data:{price:15000000,maxPrice:25000000,priceMode:"RANGE",currency:"INR"}},"en"),"₹1.5 Cr – ₹2.5 Cr");
 assert.equal(cost({data:{startingPrice:7000000,maximumPrice:14636363,currency:"INR"}},"en"),"₹70 Lakh – ₹1.46 Cr");
 assert.equal(compactPropertyPrice({data:{price:7500000,priceMode:"STARTING_FROM",currency:"INR"}},"en"),"From ₹75 Lakh");
 assert.equal(compactPropertyPrice({data:{priceMode:"ON_REQUEST"}},"en"),"Price on request");
});
test("saved display metadata retains human amounts alongside numeric search prices",()=>{
 const metadata=priceAmountMetadata({price:15000000,maxPrice:25000000,currency:"INR"});
 assert.equal(metadata.priceAmount,1.5);assert.equal(metadata.priceUnit,"CRORE");assert.equal(metadata.priceDisplay,"₹1.5 Cr");assert.equal(metadata.maxPriceDisplay,"₹2.5 Cr");
 assert.equal(priceAmountMetadata({price:null}).priceAmount,null);
});
