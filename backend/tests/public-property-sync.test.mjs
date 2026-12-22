import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {validatePublicProperties,importPublicProperties,planPublicProperties} from "../scripts/public-property-sync.mjs";
import {prisma as db} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
const publisher=()=>({id:"seed-account-test-"+randomUUID(),fullName:"Source publisher",role:"OWNER"});
const item=(owner,id)=>({id:"99acres-"+id,ownerId:owner.id,title:"Published source property",description:null,status:"PUBLISHED",publicAt:new Date().toISOString(),data:{city:"Ambala",countryCode:"IN",price:1000000,currency:"INR",listingIntent:"SALE",sourceUrl:"https://www.99acres.com/public-property-spid-"+id}});
const bundle=(owners,items)=>({version:1,kind:"PUBLIC_SOURCE_PROPERTIES",exportedAt:new Date().toISOString(),owners,items});
test("source property bundle accepts unavailable contacts but cannot contain login credentials or unpublished listings",()=>{
 const owner=publisher(),property=item(owner,"123"),source=bundle([owner],[property]);
 assert.equal(validatePublicProperties(source).owners[0].email,undefined);
 for(const field of ["email","phone","passwordHash","phoneVerifiedAt","googleSubject"])assert.throws(()=>validatePublicProperties(bundle([{...owner,[field]:"do-not-copy"}],[property])));
 assert.throws(()=>validatePublicProperties(bundle([owner],[{...property,status:"DRAFT"}])));
 assert.throws(()=>validatePublicProperties(bundle([owner],[property,property])));
 assert.throws(()=>validatePublicProperties(bundle([],[property])));
 for(const url of ["https://example.org/property","http://www.99acres.com/property","https://user:pass@www.99acres.com/property"])assert.throws(()=>validatePublicProperties(bundle([owner],[{...property,data:{sourceUrl:url}}])));
});
test("published property sync inserts once, preserves live accounts and archived rows, and rolls back failed batches",{skip:process.env.RUN_PUBLIC_PROPERTY_SYNC_TEST!=="1",timeout:180000},async()=>{
 const url=new URL(env.DATABASE_URL);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"55433");
 const tenant=await db.tenant.create({data:{id:"property-sync-test-"+randomUUID(),name:"Isolated property sync test"}});
 const existing=publisher(),fresh=publisher(),ids=[0,1,2,3,4].map(index=>String(Date.now())+index);
 try{
  const email="sync-"+randomUUID()+"@example.invalid";
  await db.user.create({data:{id:existing.id,tenantId:tenant.id,fullName:"Keep live name",role:"OWNER",email,passwordHash:"keep-existing-hash",emailVerifiedAt:new Date()}});
  await db.workspaceItem.create({data:{id:"99acres-"+ids[0],tenantId:tenant.id,ownerId:existing.id,collection:"PROPERTIES",status:"ARCHIVED",title:"Keep archived title",data:{}}});
  const source=bundle([existing,fresh],[item(fresh,ids[0]),item(existing,ids[1]),item(fresh,ids[2])]);
  const before=await planPublicProperties(source,{tenantId:tenant.id});
  assert.equal(before.existing,1);assert.equal(before.newListings,2);assert.equal(before.newPublishers,1);
  assert.equal(before.preservedOwnership,1);assert.deepEqual(before.conflicts,[]);
  assert.equal(await db.user.count({where:{tenantId:tenant.id}}),1);
  const result=await importPublicProperties(source,{tenantId:tenant.id,apply:true});
  assert.equal(result.imported,2);
  const user=await db.user.findUnique({where:{id:existing.id}}),unclaimed=await db.user.findUnique({where:{id:fresh.id}});
  assert.equal(user.fullName,"Keep live name");assert.equal(user.passwordHash,"keep-existing-hash");assert.equal(user.email,email);assert(user.emailVerifiedAt);
  for(const field of ["phone","email","passwordHash","googleSubject","phoneVerifiedAt","emailVerifiedAt"])assert.equal(unclaimed[field],null,field);
  const archived=await db.workspaceItem.findUnique({where:{id:"99acres-"+ids[0]}});
  assert.equal(archived.status,"ARCHIVED");assert.equal(archived.title,"Keep archived title");
  assert.equal(archived.ownerId,existing.id,"A differing source owner must never reassign an existing listing");
  const repeated=await importPublicProperties(source,{tenantId:tenant.id,apply:true});
  assert.equal(repeated.newListings,0);assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id}}),3);
  const rejected=bundle([fresh],[item(fresh,ids[3]),{...item(fresh,ids[4]),data:{...item(fresh,ids[4]).data,canonicalLocation:{countryId:"nonexistent-country"}}}]);
  await assert.rejects(importPublicProperties(rejected,{tenantId:tenant.id,apply:true}));
  assert.equal(await db.workspaceItem.count({where:{tenantId:tenant.id}}),3,"Failed batch must leave no partial properties");
  await db.user.update({where:{id:fresh.id},data:{status:"SUSPENDED"}});
  const blocked=await planPublicProperties(bundle([fresh],[item(fresh,ids[3])]),{tenantId:tenant.id});
  assert.equal(blocked.conflicts.length,1);
 }finally{
  await db.property.deleteMany({where:{tenantId:tenant.id}});
  await db.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await db.tenant.delete({where:{id:tenant.id}});
  await db.$disconnect();
 }
});
