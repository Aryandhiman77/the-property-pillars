import assert from "node:assert/strict";
import {test} from "node:test";
import {roleSections, type ProfileRole} from "@the-property-pillar/contracts";
import {completionTarget, profileFieldId, profileSteps} from "../src/features/profiles/completion-navigation";
import {splitFieldErrors} from "../src/lib/form-validation";

test("completion targets resolve every role field, including merged Account steps",()=>{
  for(const role of Object.keys(roleSections) as ProfileRole[]){
    for(const section of roleSections[role])for(const field of section.fields){
      const target=completionTarget(role,section.title,field.label);
      assert.ok(target,`${role}: ${section.title}/${field.label}`);
      assert.equal(target.id,profileFieldId(field.key));
      assert.ok(profileSteps(role)[target.step].section?.fields.includes(field));
    }
    for(const [label,id] of Object.entries({"Full name":"account-field-name","Mobile number":"account-field-phone",Email:"account-field-email"})){
      assert.deepEqual(completionTarget(role,"Account",label),{step:0,id});
    }
  }
});

test("worker Account completion resolves work, address, map and merged rate fields",()=>{
  for(const [label,key] of Object.entries({"Work purpose":"trade","Primary skill":"trade","Worker address":"workerAddress","Google Maps link":"googleMapsUrl","Rate amount":"rate",Currency:"currency"})){
    assert.deepEqual(completionTarget("BLUE_COLLAR_WORKER","Account",label),{step:0,id:"profile-field-"+key});
  }
  assert.equal(completionTarget("BUILDER","Missing step","Missing field"),undefined);
  assert.equal(completionTarget("PROFESSIONAL","Account","Work purpose"),undefined);
  assert.equal(completionTarget("BLUE_COLLAR_WORKER","Account","Missing field"),undefined);
});

test("nested row errors stay visible at the row collection and unknown errors remain in the summary",()=>{
  const result=splitFieldErrors({"qualifications[0].name":"Enter qualification.","qualifications.1.year":"Enter year.",server:"Please try again."},["qualifications"]);
  assert.deepEqual(result,{fields:{qualifications:"Enter qualification. Enter year."},general:"Please try again."});
});
