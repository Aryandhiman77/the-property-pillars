import assert from "node:assert/strict";
import {test} from "node:test";
import {arrivalEvidence,completionCodeReady,serviceArrival} from "../src/skilled-services/arrival.js";
import {completionEmailCode} from "../src/skilled-services/completion-email.js";
import {issueOtp} from "../src/skilled-services/security.js";

const destination={latitude:30.335,longitude:76.865};
const fix=(overrides={})=>({...destination,accuracy:8,speed:null,heading:null,deviceAt:Date.now(),sequence:1,...overrides});
test("arrival uses a distinct destination radius and fresh measured GPS",()=>{
  assert(arrivalEvidence(fix(),destination,100));
  assert(arrivalEvidence(fix({latitude:30.33589}),destination,100));
  assert.equal(arrivalEvidence(fix({latitude:30.33591}),destination,100),undefined);
  assert.equal(arrivalEvidence(fix({accuracy:500}),destination,100),undefined);
  assert.equal(arrivalEvidence(fix({deviceAt:Date.now()-31000}),destination,100),undefined);
  assert.equal(arrivalEvidence(fix({deviceAt:Date.now()+2000}),destination,100),undefined);
  assert.equal(arrivalEvidence(fix({latitude:NaN}),destination,100),undefined);
  assert.equal(arrivalEvidence(fix(),{...destination,latitude:null},100),undefined);
});
test("the 300 metre arrival area accepts standard GPS inside the zone and rejects points outside it",()=>{
  const evidence=arrivalEvidence(fix({latitude:destination.latitude-0.002,accuracy:133}),destination,300);
  assert(evidence&&evidence.distanceMeters>200&&evidence.distanceMeters<300);
  assert.equal(evidence.radiusMeters,300);
  assert.equal(arrivalEvidence(fix({latitude:destination.latitude-0.003,accuracy:133}),destination,300),undefined);
});
test("simulated arrival is not accepted outside the development server",()=>{
  assert.equal(arrivalEvidence(fix(),destination,300,"TEST"),undefined);
  const arrival={source:"TEST",detectedAt:new Date().toISOString(),radiusMeters:300,distanceMeters:20,accuracyMeters:1};
  assert.equal(serviceArrival({arrival}),undefined);
});
test("a saved address or selected pin does not pretend the worker has arrived",()=>{
  const selected={source:"ADDRESS",...destination,address:"Customer area",selectedAt:new Date().toISOString(),trackingPin:{source:"PIN",...destination,selectedAt:new Date().toISOString(),trackingVersion:2}};
  assert.equal(serviceArrival(selected),undefined);
  assert.equal(completionCodeReady({mode:"INSTANT",status:"ACCEPTED",arrivedAt:null,acceptanceLocation:selected}),false);
  assert.equal(completionCodeReady({mode:"NORMAL",status:"ACCEPTED",arrivedAt:null,acceptanceLocation:null}),true);
  assert.equal(completionCodeReady({mode:"INSTANT",status:"ARRIVED",arrivedAt:new Date(),acceptanceLocation:null}),true);
});
test("email codes are customer-only, current, unexpired, and absent from ordinary messages",()=>{
  const arrival=arrivalEvidence(fix(),destination,100)!;
  const service={id:"mail-test",requesterId:"customer",workerId:"worker",mode:"INSTANT",status:"EN_ROUTE",arrivedAt:null,acceptanceLocation:{arrival},...issueOtp({id:"mail-test",requesterId:"customer",workerId:"worker"})};
  const result=completionEmailCode(service,"customer","service:completion-code:ready");
  assert.match(result!.code,/^\d{6}$/);
  assert.equal(completionEmailCode(service,"worker","service:completion-code:ready"),undefined);
  assert.equal(completionEmailCode(service,"customer","service:request:accepted"),undefined);
  assert.equal(completionEmailCode({...service,acceptanceLocation:null},"customer","service:completion-code:ready"),undefined);
  assert.equal(completionEmailCode({...service,status:"CANCELLED"},"customer","service:completion-code:ready"),undefined);
  assert.equal(completionEmailCode({...service,otpExpiresAt:new Date(Date.now()-1)},"customer","service:completion-code:ready"),undefined);
  assert.equal(completionEmailCode({...service,otpUsedAt:new Date()},"customer","service:completion-code:ready"),undefined);
});
