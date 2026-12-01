import {test} from "node:test";
import assert from "node:assert/strict";
import {listingStepErrors,requiredListingFields} from "../src/features/dashboard/listing-validation";
import {mergeApartmentOptions,getPropertyTypeOptions} from "../src/features/dashboard/collection-config";
import {marketplaceMetadata} from "../src/features/marketplace/metadata";
const details={listingKind:"Individual property",listingIntent:"SALE",propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT",countryCode:"IN",state:"Maharashtra",city:"Mumbai",locality:"Bandra",postalCode:"400050",areaValue:900,areaUnit:"sqft",bedrooms:0,constructionStatus:"READY_TO_MOVE",price:10000000,currency:"INR",reraApplicable:"NO"};
test("Continue validates only its stage; conditional rules include zero bedrooms and request pricing",()=>{
  const empty=listingStepErrors("","",{},0);assert.ok(empty.title&&empty.propertyType&&empty.price);assert.equal(empty.mediaUrls,undefined);
  assert.deepEqual(listingStepErrors("Apartment in Bandra","",details,0),{});
  assert.ok(listingStepErrors("Apartment in Bandra","",details,1).mediaUrls);
  assert.ok(listingStepErrors("Apartment in Bandra","",details,1).description);
  assert.deepEqual(listingStepErrors("Apartment in Bandra","A well maintained apartment with access to local shops and public transport.",{...details,mediaUrls:["photo"],consentAccepted:true}),{});
  assert.equal(listingStepErrors("Apartment in Bandra","",{...details,price:"",priceMode:"ON_REQUEST"},0).price,undefined);
  assert.ok(listingStepErrors("Apartment in Bandra","",{...details,constructionStatus:"UNDER_CONSTRUCTION"},0).possessionDate);
  assert.ok(listingStepErrors("Apartment in Bandra","",{...details,listingIntent:"RENT"},0).priceFrequency);
  assert.ok(listingStepErrors("Apartment in Bandra","",{...details,postalCode:"123"},0).postalCode);
  assert.ok(requiredListingFields({...details,reraApplicable:"YES"}).has("reraNumber"));
  assert.equal(requiredListingFields(details).has("totalFloors"),false);
});
test("Apartment and Flat share one choice while a saved value stays editable",()=>{
  const options=getPropertyTypeOptions("RESIDENTIAL","Flat");
  assert.equal(options.filter(o=>o.label==="Apartment / Flat").length,1);
  assert.ok(options.some(o=>o.value==="Flat"));
  assert.equal(options.some(o=>o.label==="Apartment"||o.label==="Flat"),false);
  assert.equal(mergeApartmentOptions([{value:"APARTMENT",label:"Apartment"},{value:"FLAT",label:"Flat"}]).length,1);
});
test("directory and posting pages have distinct location-aware titles",()=>{
  assert.equal((marketplaceMetadata("properties",{intent:"SALE",city:"Mumbai"}).title as {absolute:string}).absolute,"Homes for sale in Mumbai – The Property Pillar");
  assert.notDeepEqual(marketplaceMetadata("jobs").title,marketplaceMetadata("materials").title);
  assert.match((marketplaceMetadata("post-property").title as {absolute:string}).absolute,/Post property for free/);
});
