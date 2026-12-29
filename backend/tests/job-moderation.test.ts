import assert from "node:assert/strict";
import {test} from "node:test";
import {env} from "../src/config/env.js";
import {moderateListing} from "../src/workspace/listing-moderation.js";

test("Gemini job review sends the whole offer in one request and maps illegal excerpts to fields",async t=>{
 const previous=env.GEMINI_API_KEY;env.GEMINI_API_KEY="test-only";t.after(()=>{env.GEMINI_API_KEY=previous;});
 const requests:{policy:string;fields:Record<string,string>}[]=[];
 t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
  const body=JSON.parse(String(init.body)),fields=JSON.parse(body.contents[0].parts[0].text).fields;
  requests.push({policy:body.systemInstruction.parts[0].text,fields});
  return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({issues:[{field:"description",reason:"illegal",excerpt:"fixture prohibited activity"}]})}]}}]});
 });
 await assert.rejects(moderateListing("jobs","PUBLISHED","Installer review fixture","Install equipment. fixture prohibited activity",{employerName:"Review fixture",salaryMin:100,salaryMax:200,currency:"INR",skills:["Installation"],responsibilities:["Test fixtures"],qualifications:["Relevant skills"],benefits:["Paid leave"]}),error=>{
  assert.equal((error as {code:string}).code,"LISTING_CONTENT_REJECTED");
  const details=(error as {details:{issues:{reason:string;field:string;excerpt:string}[];fieldErrors:Record<string,string>}}).details;
  assert.deepEqual(details.issues,[{field:"description",reason:"illegal",excerpt:"fixture prohibited activity"}]);assert.match(details.fieldErrors.description!,/illegal/);return true;
 });
 assert.equal(requests.length,1);assert.match(requests[0]!.policy,/illegal activity/);
 assert.match(requests[0]!.policy,/must be directly related to real estate/);assert.match(requests[0]!.policy,/only when its supplied context clearly connects/);
 for(const key of ["title","description","employerName","salaryMin","salaryMax","currency","skills","responsibilities","qualifications","benefits"])assert(requests[0]!.fields[key],key);
});
test("out-of-industry job responses are rejected against the job title",async t=>{
 const previous=env.GEMINI_API_KEY;env.GEMINI_API_KEY="test-only";t.after(()=>{env.GEMINI_API_KEY=previous;});
 t.mock.method(globalThis,"fetch",async()=>Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({issues:[{field:"title",reason:"unrelated",excerpt:"Restaurant chef"}]})}]}}]}));
 await assert.rejects(moderateListing("jobs","PUBLISHED","Restaurant chef","Cook meals for a restaurant.",{employerName:"Restaurant fixture"}),error=>{
  const details=(error as {details:{issues:{field:string;reason:string}[]}}).details;assert.equal(details.issues[0]?.field,"title");assert.equal(details.issues[0]?.reason,"unrelated");return true;
 });
});
test("recruitment review distinguishes a plumber vacancy from service adverts without title-only rejection",async t=>{
 const previous=env.GEMINI_API_KEY;env.GEMINI_API_KEY="test-only";t.after(()=>{env.GEMINI_API_KEY=previous;});
 const policies:string[]=[];
 t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
  const body=JSON.parse(String(init.body));policies.push(body.systemInstruction.parts[0].text);
  const fields=JSON.parse(body.contents[0].parts[0].text).fields;
  return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({issues:fields.description.includes("repair services")?[{field:"description",reason:"unrelated",excerpt:"repair services"}]:[]})}]}}]});
 });
 await assert.doesNotReject(moderateListing("jobs","PUBLISHED","Plumber","Property maintenance company recruiting a plumber for its facilities team.",{employerName:"Property maintenance fixture",category:"SKILLED_TRADES"}));
 await assert.rejects(moderateListing("jobs","PUBLISHED","Plumber","I offer repair services at your home.",{category:"SKILLED_TRADES"}),{code:"LISTING_CONTENT_REJECTED"});
 assert(policies.every(policy=>policy.includes("A company recruiting a plumber is a job")&&policy.includes("do not reject a vacancy or assign a category based only on its title")));
});
