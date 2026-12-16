import assert from "node:assert/strict";
import {test} from "node:test";
import {ApiClientError} from "../../lib/api/client";
import {verificationErrors} from "./verification-errors";

test("duplicate identities remain inline while the identity field is visible",()=>{
  for(const field of ["phone","email"]){
    const result=verificationErrors(new ApiClientError("Already in use.",409,{[field]:"This contact is already linked to another account."}),[field]);
    assert.deepEqual(result,{fields:{[field]:"This contact is already linked to another account."},message:""});
  }
});
test("phone/email conflicts become a visible summary on the OTP step",()=>{
  for(const field of ["phone","email"]){
    assert.deepEqual(verificationErrors(new ApiClientError("Contact in use.",409,{[field]:"This contact is already linked to another account."}),["code"]),
      {fields:{},message:"This contact is already linked to another account."});
  }
});
test("visible code errors and hidden or unknown field errors are all retained",()=>{
  assert.deepEqual(verificationErrors(new ApiClientError("Validation failed.",422,{code:"Invalid code.",email:"Email already registered.",challengeId:"Request another code."}),["code"]),
    {fields:{code:"Invalid code."},message:"Email already registered. Request another code."});
});
test("registration field paths and general failures remain visible",()=>{
  assert.deepEqual(verificationErrors(new ApiClientError("Invalid registration.",422,{"registration.phone":"Invalid phone."}),["phone"]),{fields:{phone:"Invalid phone."},message:""});
  assert.equal(verificationErrors(new ApiClientError("Wait before resending.",429),["code"]).message,"Wait before resending.");
  assert.equal(verificationErrors(new Error("Network unavailable."),["email"]).message,"Network unavailable.");
});
