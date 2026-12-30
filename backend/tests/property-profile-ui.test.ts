import assert from "node:assert/strict";
import test from "node:test";
import {propertyRequiredFields,roleSections} from "@the-property-pillar/contracts";
import {collectionConfigs,collectionSchemas,propertyInputKeys} from "../src/workspace/config.js";
import {validateTransitionReadiness} from "../src/workspace/validation.js";

const details={listingKind:"Individual property",listingIntent:"SALE",propertyCategory:"RESIDENTIAL",propertyType:"APARTMENT",countryCode:"IN",state:"Maharashtra",city:"Mumbai",locality:"Bandra",postalCode:"400050",areaValue:900,areaUnit:"SQFT",bedrooms:2,constructionStatus:"READY_TO_MOVE",price:10000000,currency:"INR",reraApplicable:"NO",mediaUrls:["/api/v1/uploads/"+"a".repeat(64)+".webp"],consentAccepted:true,wizardStep:18};

test("property contact names work on submission and edits without relaxing strict input validation",()=>{
  const schema=collectionSchemas.properties;
  const saved=schema.parse({...details,listedByName:"  Listing Contact  "});
  assert.equal(saved.listedByName,"Listing Contact");
  assert.doesNotThrow(()=>validateTransitionReadiness("properties","PENDING_REVIEW",saved,"A well maintained apartment close to shops, schools and public transport."));
  assert.ok(propertyInputKeys.has("listedByName"));
  assert.equal(schema.parse({...saved,listedByName:"Updated Contact"}).listedByName,"Updated Contact");
  assert.equal(schema.parse(details).listedByName,undefined);
  assert.equal(schema.safeParse({...details,listedByName:"A".repeat(121)}).success,false);
  assert.equal(schema.safeParse({...details,unexpectedField:true}).success,false);
  assert.ok(!collectionConfigs.properties.publicDataKeys?.includes("listedByName"));
});

test("parking can be submitted without either optional parking area",()=>{
  for(const parking of ["OPEN_PARKING","COVERED_PARKING","OPEN_AND_COVERED"]){
    const fields={...details,parking};
    assert.equal(propertyRequiredFields(fields).includes("openParkingArea"),false);
    assert.equal(propertyRequiredFields(fields).includes("coveredParkingArea"),false);
    assert.doesNotThrow(()=>validateTransitionReadiness("properties","PENDING_REVIEW",fields,"A well maintained apartment close to shops, schools and public transport."));
  }
});
test("profile forms provide a Maps link and no coordinate or WhatsApp-channel controls",()=>{
  const fields=Object.values(roleSections).flatMap(sections=>sections.flatMap(section=>section.fields));
  assert.equal(fields.some(field=>["latitude","longitude","whatsappchannelUrl"].includes(field.key)),false);
  for(const role of ["DEALER","BUILDER","VENDOR","PROFESSIONAL","BLUE_COLLAR_WORKER"] as const)assert.equal(roleSections[role].flatMap(section=>section.fields).filter(field=>field.key==="googleMapsUrl").length,1,role);
});
