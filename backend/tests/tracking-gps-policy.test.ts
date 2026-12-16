import assert from "node:assert/strict";
import {test} from "node:test";

test("approximate live GPS does not weaken saved/private destination precision",async()=>{
  const {trackingFixSchema,fixSchema}=await import("../src/skilled-services/security.js");
  const {validateInitialLocation}=await import("../src/skilled-services/private-location.js");
  const fix={latitude:30.335,longitude:76.865,accuracy:114,speed:null,heading:null,deviceAt:Date.now(),sequence:1};
  assert.equal(trackingFixSchema.safeParse(fix).success,true);
  assert.equal(fixSchema.safeParse(fix).success,false);
  assert.throws(()=>validateInitialLocation(fix),error=>(error as {code?:string}).code==="GPS_QUALITY");
  for(const accuracy of [500,50000])assert.equal(trackingFixSchema.parse({...fix,accuracy}).accuracy,accuracy);
  for(const accuracy of [0,-1,Infinity,NaN])assert.equal(trackingFixSchema.safeParse({...fix,accuracy}).success,false);
});

test("manual pin is version fenced and never exposes invented GPS fields",async()=>{
  const {selectedServiceOrigin}=await import("../src/skilled-services/selected-origin.js");
  const original={source:"ADDRESS",latitude:30.335,longitude:76.865,address:"Saved address",selectedAt:new Date().toISOString()};
  const value={...original,trackingPin:{source:"PIN",latitude:30.336,longitude:76.866,selectedAt:new Date().toISOString(),trackingVersion:3}};
  assert.equal(selectedServiceOrigin(value,1)?.source,"ADDRESS");
  assert.equal(selectedServiceOrigin(value,2),undefined);
  assert.equal(selectedServiceOrigin(value,3)?.source,"PIN");
  assert.equal(selectedServiceOrigin(value,3)?.latitude,30.336);
  assert.equal("accuracy" in selectedServiceOrigin(value,3)!,false);
  assert.equal("deviceAt" in selectedServiceOrigin(value,3)!,false);
  assert.equal(selectedServiceOrigin({...value,trackingPin:{...value.trackingPin,latitude:NaN}},3),undefined);
  assert.equal(selectedServiceOrigin({...original,source:"PIN"},1)?.source,"PIN");
  assert.equal(selectedServiceOrigin({...original,source:"PIN"},2),undefined);
});

test("map acceptance requires a confirmed finite pin and its corresponding address",async()=>{
  const {acceptanceSchema}=await import("../src/skilled-services/service.js");
  const startingLocation={latitude:30.335,longitude:76.865,address:"Confirmed starting street, Ambala",confirmed:true};
  assert.equal(acceptanceSchema.safeParse({consent:true,startingLocation}).success,true);
  for(const change of [{confirmed:false},{latitude:91},{longitude:181},{address:" "}])assert.equal(acceptanceSchema.safeParse({consent:true,startingLocation:{...startingLocation,...change}}).success,false);
  assert.equal(acceptanceSchema.safeParse({consent:true,startingLocation,workerAddressId:"another-source",workerAddressUpdatedAt:new Date().toISOString()}).success,false);
  assert.equal(acceptanceSchema.safeParse({consent:true,startingLocation:{...startingLocation,accuracy:1}}).success,false);
});

test("tracking authorization requires consent and exactly one explicit location source",async()=>{
  const {resumeSchema}=await import("../src/skilled-services/tracking.js");
  const input={consent:true,publisherKey:"a82cd352-726c-41fd-82d7-7bd2518c2a0c",transportMode:"DRIVE",selectedPin:{latitude:30.335,longitude:76.865}};
  assert.equal(resumeSchema.safeParse(input).success,true);
  assert.equal(resumeSchema.safeParse({...input,consent:false}).success,false);
  assert.equal(resumeSchema.safeParse({...input,selectedPin:undefined}).success,false);
  assert.equal(resumeSchema.safeParse({...input,selectedPin:{latitude:91,longitude:76}}).success,false);
  assert.equal(resumeSchema.safeParse({...input,selectedPin:{...input.selectedPin,accuracy:1,deviceAt:Date.now()}}).success,false);
  assert.equal(resumeSchema.safeParse({...input,initialFix:{latitude:30.335,longitude:76.865,accuracy:500,speed:null,heading:null,deviceAt:Date.now(),sequence:1}}).success,false);
});

test("starting a persistent stream requires consent but can wait for its first sensor fix",async()=>{
  const {startSchema}=await import("../src/skilled-services/tracking.js");
  const {trackingStart}=await import("../src/skilled-services/tracking-start.js");
  const input={consent:true,publisherKey:"a82cd352-726c-41fd-82d7-7bd2518c2a0c"};
  assert.equal(startSchema.parse(input).transportMode,"DRIVE");
  assert.equal(startSchema.safeParse({...input,consent:false}).success,false);
  assert.equal(startSchema.safeParse({...input,selectedPin:{latitude:30.335,longitude:76.865}}).success,false);
  assert.equal(trackingStart({trackingStarted:{at:"invalid",authSessionId:"session",autoResume:true}}),undefined);
  const metadata={at:new Date().toISOString(),authSessionId:"original-session",autoResume:true};
  assert.deepEqual(trackingStart({trackingStarted:metadata}),metadata);
  assert.equal(trackingStart({trackingStarted:{...metadata,autoResume:false}})?.autoResume,false);
});

test("manual test publication is disabled outside development and cannot masquerade as a GPS payload",async()=>{
  const {publishLocation,publishSchema}=await import("../src/skilled-services/tracking.js");
  const {env}=await import("../src/config/env.js");
  assert.notEqual(env.NODE_ENV,"development");
  const fix={latitude:30.335,longitude:76.865,accuracy:1,speed:null,heading:null,deviceAt:Date.now(),sequence:1};
  const input={serviceId:"test-service",trackingId:"a82cd352-726c-41fd-82d7-7bd2518c2a0c",trackingVersion:1,publisherKey:"a82cd352-726c-41fd-82d7-7bd2518c2a0c",fix};
  assert.equal(publishSchema.safeParse({...input,fix:{...fix,source:"TEST"}}).success,false);
  await assert.rejects(()=>publishLocation({sessionId:"test-session",tenantId:"test-tenant",userId:"test-worker",name:"Test worker",role:"BLUE_COLLAR_WORKER"},input,{test:true}),error=>(error as {statusCode?:number}).statusCode===404);
});
