import {test} from "node:test";
import assert from "node:assert/strict";
import {fillMissing,remapReferences,validateBundle} from "../scripts/seed-marketplace.mjs";
import {eligibleAccount,requestedRegion,mergeRegistrations} from "../scripts/export-marketplace-seed.mjs";

test("seed eligibility requires a sourced account, contact and actual listing",()=>{
  const user={id:"seed-business-1",role:"VENDOR",phone:"+919810000001"};
  assert.equal(eligibleAccount(user,[{id:"item"}]),true);
  assert.equal(eligibleAccount({...user,id:"registered-member"},[{}]),false);
  assert.equal(eligibleAccount({...user,phone:null},[{}]),false);
  assert.equal(eligibleAccount({...user,phone:null,email:"old@example.invalid"},[{}]),false);
  assert.equal(eligibleAccount(user,[]),false);
  assert.equal(eligibleAccount({...user,role:"ADMIN"},[{}]),false);
  assert.equal(requestedRegion({data:{city:"New York City"}}),false);
  assert.equal(requestedRegion({data:{countryCode:"US"}}),false);
  assert.equal(requestedRegion({data:{city:"Patna"}}),true);
});
test("portable references include nested specification keys; edits and explicit false are preserved",()=>{
  const ids=new Map([["old","new"]]);
  assert.deepEqual(remapReferences({categoryId:"old",specifications:{old:5},mediaUrls:["https://example.com/photo.jpg"]},ids),
    {categoryId:"new",specifications:{new:5},mediaUrls:["https://example.com/photo.jpg"]});
  assert.deepEqual(fillMissing({name:"Changed",website:null,active:false,tags:[]},{name:"Old",website:"https://business.example",active:true,tags:["Cement"]}),
    {website:"https://business.example",tags:["Cement"]});
});
test("same-name business duplicates require the same official site and contact; all listings survive",()=>{
  const original={user:{id:"seed-account-a",role:"BUILDER",fullName:"Builder Ltd",phone:"+919810000001"},contactOrigin:"SOURCED_PUBLISHER",detail:{website:"https://builder.example/"},choices:[],items:[{id:"one",data:{sourceListing:{relatedBusinessContacts:[{profileId:"a"}]}}}]};
  const primary={...original,user:{...original.user,id:"seed-account-b"},contactOrigin:"ACCOUNT",items:[{id:"two",data:{}}]};
  const merged=mergeRegistrations([original,primary]);
  assert.equal(merged.length,1);assert.equal(merged[0].user.id,"seed-account-b");assert.equal(merged[0].items.length,2);
  assert.equal(merged[0].items[1].data.sourceListing.relatedBusinessContacts[0].profileId,"b");
  assert.equal(mergeRegistrations([original,{...primary,user:{...primary.user,fullName:"Unrelated business"}}]).length,2);
});
test("invalid or repeated registrations are rejected before writes",()=>{
  const reg={user:{id:"seed-a",role:"VENDOR",email:"sales@business.example"},items:[{id:"product-a",collection:"MATERIAL_PRODUCTS",data:{countryCode:"IN"}}]};
  const bundle={version:1,masters:[],specifications:[],businesses:{registrations:[]},registrations:[reg]};
  assert.doesNotThrow(()=>validateBundle(bundle));
  assert.throws(()=>validateBundle({...bundle,version:99}));
  assert.throws(()=>validateBundle({...bundle,registrations:[reg,reg]}));
  assert.throws(()=>validateBundle({...bundle,registrations:[{...reg,items:[{...reg.items[0],data:{city:"New York City"}}]}]}));
});

test("current catalogue accepts registered listing owners and all regions, but rejects private files",()=>{
 const registration={user:{id:"registered-vendor",role:"VENDOR",email:"sales@business.example"},items:[{id:"registered-product",collection:"MATERIAL_PRODUCTS",data:{countryCode:"US"}}],files:[]};
 const bundle={version:1,scope:"CURRENT_CATALOGUE",masters:[],specifications:[],businesses:{registrations:[]},registrations:[registration]};
 assert.doesNotThrow(()=>validateBundle(bundle));
 assert.throws(()=>validateBundle({...bundle,scope:undefined}));
 assert.throws(()=>validateBundle({...bundle,registrations:[{...registration,files:[{visibility:"PROTECTED",storageKey:"document"}]}]}));
 assert.throws(()=>validateBundle({...bundle,registrations:[{...registration,files:[{visibility:"PUBLIC",storageKey:"../private"}]}]}));
});

