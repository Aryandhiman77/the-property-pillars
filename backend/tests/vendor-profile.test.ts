import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import request from "supertest";
import {profileFieldRequired,profileFieldVisible,roleSections} from "@the-property-pillar/contracts";
import {app} from "../src/app.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {sessionService} from "../src/services/session.service.js";
import {supplyBrands} from "../src/profiles/vendor-supplies.js";
import {getAccountProfile,updateAccountProfile} from "../src/services/account.service.js";
import {contentModerationProvider} from "../src/workspace/moderation-provider.js";

test("vendor requirements include address, PIN and conditional custom supplies",()=>{
  const address=roleSections.VENDOR.find(section=>section.title==="Address")!;
  assert.equal(address.fields.find(field=>field.key==="localityText")?.kind,"text");
  for(const key of ["postalCode","address"])assert.equal(address.fields.find(field=>field.key===key)?.required,true);
  const fields=roleSections.VENDOR.flatMap(section=>section.fields);
  for(const removed of ["minimumOrder","leadTime","locality"])assert.equal(fields.some(field=>field.key===removed),false);
  const business=roleSections.VENDOR.find(section=>section.title==="Business")!;
  for(const removed of ["contactName","businessType","about","logo","cover"])assert.equal(business.fields.some(field=>field.key===removed),false);
  for(const [role,sections] of Object.entries(roleSections)){
    assert.equal(sections.flatMap(section=>section.fields).some(field=>field.key==="logo"),false);
    const account=sections.find(section=>["Account","Personal","Contact person"].includes(section.title))!;
    assert.equal(account.fields.filter(field=>field.key==="cover").length,role==="BLUE_COLLAR_WORKER"?0:1);
  }
  assert.ok(roleSections.VENDOR[0].fields.some(field=>field.key==="useMobileForWhatsapp"));
  const other=fields.find(field=>field.key==="otherBrands")!;
  assert.equal(profileFieldVisible(other,{brands:[]},[]),false);
  assert.equal(profileFieldRequired(other,{brands:["other"]},[{id:"other",name:"Other",code:"OTHER"}]),true);
  assert.equal(new Set(supplyBrands).size,supplyBrands.length);
});

test("vendor profile saves verified WhatsApp, map pin, free-text locality and custom supplies",{skip:process.env.RUN_VENDOR_PROFILE_CHECK!=="1"},async(t)=>{
  const database=new URL(env.DATABASE_URL);assert.ok(["localhost","127.0.0.1"].includes(database.hostname));
  // Remove only fixtures left behind by an interrupted run of this check.
  const abandoned=await prisma.tenant.findMany({where:{name:"Vendor profile isolated check",users:{some:{fullName:"Vendor fixture",email:{endsWith:"@example.invalid"}},every:{fullName:"Vendor fixture",email:{endsWith:"@example.invalid"}}}},select:{id:true}});
  async function cleanup(id:string){
    await prisma.domainProfile.deleteMany({where:{user:{tenantId:id}}});
    await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:id}});
    await prisma.tenant.delete({where:{id}});
  }
  for(const fixture of abandoned)await cleanup(fixture.id);
  const tenant=await prisma.tenant.create({data:{name:"Vendor profile isolated check",masterCatalogVersion:5}});
  try{
    const phone="+919876540123";
    const user=await prisma.user.create({data:{tenantId:tenant.id,role:"VENDOR",fullName:"Vendor fixture",email:randomUUID()+"@example.invalid",phone,passwordHash:"fixture"}});
    const session=await sessionService.issue({userId:user.id,tenantId:tenant.id,role:"VENDOR",passwordHash:"fixture"});
    const cookie=env.SESSION_COOKIE_NAME+"="+session.token,path="/api/v1/profiles";
    const get=(url:string)=>request(app).get(path+url).set("Cookie",cookie);
    let profile=(await get("/me").expect(200)).body.data;
    const accountSession={sessionId:randomUUID(),name:user.fullName,userId:user.id,tenantId:tenant.id,role:"VENDOR" as const};
    await prisma.vendorProfile.update({where:{profileId:profile.id},data:{about:"Existing supplier description"}});
    assert.equal((await getAccountProfile(accountSession)).aboutMe,"Existing supplier description");
    const moderation=t.mock.method(contentModerationProvider,"check",async()=>[]);
    try{await updateAccountProfile(accountSession,{aboutMe:"Materials supplied by our business."});}finally{moderation.mock.restore();}
    assert.equal((await getAccountProfile(accountSession)).aboutMe,"Materials supplied by our business.");
    assert.equal((await prisma.vendorProfile.findUniqueOrThrow({where:{profileId:profile.id}})).about,"Materials supplied by our business.");
    const patch=(section:string,values:Record<string,unknown>)=>request(app).patch(path+"/me/VENDOR").set("Cookie",cookie).send({revision:profile.revision,section,values});
    await patch("Account",{useMobileForWhatsapp:true,whatsapp:phone}).expect(422);
    await prisma.user.update({where:{id:user.id},data:{phoneVerifiedAt:new Date()}});
    await patch("Account",{useMobileForWhatsapp:true,whatsapp:"+919876540456"}).expect(422);
    profile=(await patch("Account",{useMobileForWhatsapp:true,whatsapp:phone}).expect(200)).body.data;
    assert.equal(profile.values.whatsapp,phone);assert.equal(profile.values.useMobileForWhatsapp,true);
    const masters=async(kind:string,q:string,parentId?:string)=>(await get("/masters").query({kind,q,...(parentId?{parentId}:{})}).expect(200)).body.data.items as {id:string;name:string;code:string}[];
    const country=(await masters("COUNTRY","India")).find(row=>row.code==="IN")!;
    const state=(await masters("STATE","Haryana",country.id))[0]!;
    const city=(await masters("CITY","Ambala",state.id))[0]!;
    assert.ok(city);
    const missing=profile.completion.incompleteSections.find((section:{key:string})=>section.key==="Address").missing;
    assert.ok(missing.includes("Formatted address"));assert.ok(missing.includes("Postal code"));
    const maps="https://www.google.com/maps?q=30.6942,76.8606";
    profile=(await patch("Address",{country:country.id,state:state.id,city:city.id,localityText:"Industrial Area Phase 2",postalCode:"134003",address:"12, Industrial Area Phase 2, Ambala, Haryana 134003",googleMapsUrl:maps}).expect(200)).body.data;
    assert.equal(profile.values.latitude,30.6942);assert.equal(profile.values.longitude,76.8606);assert.equal(profile.values.googleMapsUrl,maps);
    assert.equal(profile.values.localityText,"Industrial Area Phase 2");
    const categories=await masters("MATERIAL_CATEGORY","Other"),brands=await masters("BRAND","");
    const categoryOther=categories.find(row=>row.code==="OTHER")!,brandOther=brands.find(row=>row.code==="OTHER")!;
    assert.ok(categoryOther&&brandOther);assert.equal(brands.length,supplyBrands.length);
    for(const name of ["Tata Tiscon","Kajaria","Astral","Dr. Fixit","Jaquar"])assert.ok(brands.some(row=>row.name===name));
    await patch("Supplies",{categories:[categoryOther.id],brands:[brandOther.id]}).expect(422);
    profile=(await patch("Supplies",{categories:[categoryOther.id],brands:[brandOther.id],otherCategories:"Reclaimed timber",otherBrands:"Local Build Supplies"}).expect(200)).body.data;
    const saved=(await get("/me").expect(200)).body.data;
    assert.equal(saved.values.otherCategories,"Reclaimed timber");assert.equal(saved.values.otherBrands,"Local Build Supplies");assert.equal(saved.values.postalCode,"134003");
    assert.equal(saved.selected.find((row:{id:string})=>row.id===brandOther.id)?.code,"OTHER");
    await patch("Delivery",{minimumOrder:"10"}).expect(422);
    profile=(await patch("Account",{useMobileForWhatsapp:false,whatsapp:null}).expect(200)).body.data;
    assert.equal(profile.values.whatsapp,null);
    const count=await prisma.masterItem.count({where:{tenantId:tenant.id,kind:"BRAND"}});
    await masters("BRAND","Astral");assert.equal(await prisma.masterItem.count({where:{tenantId:tenant.id,kind:"BRAND"}}),count);
    assert.equal((await prisma.tenant.findUniqueOrThrow({where:{id:tenant.id}})).masterCatalogVersion,6);
  }finally{await cleanup(tenant.id);}
});
