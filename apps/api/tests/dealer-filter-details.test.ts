import assert from "node:assert/strict";
import test from "node:test";
import {randomUUID} from "node:crypto";
import {roleSections} from "@the-property-pillar/contracts";
import {completion,fieldSchema,saveSection,snapshot} from "../src/profiles/profile.js";
import {prisma} from "../src/database/prisma.js";
import {env} from "../src/config/env.js";
import {propertyFacetOptions,propertyFacetQuery} from "../src/workspace/property-facets.js";
import {listingProfile} from "../src/workspace/listing-profile.js";
import request from "supertest";
import {app} from "../src/app.js";
import {publicBusinessProfiles} from "../src/profiles/public.js";
import {publicPropertyPosters} from "../src/workspace/property-posters.js";

test("dealer established month validates a real month and rejects future dates",()=>{
  const field=roleSections.DEALER.flatMap(s=>s.fields).find(f=>f.key==="establishedMonth")!;
  assert.equal(fieldSchema(field).safeParse("2020-06").success,true);
  for(const value of ["2020-00","2020-13","2020","2099-01"])
    assert.equal(fieldSchema(field).safeParse(value).success,false);
});

test("builder profile uses account identity and location dependent markets",()=>{
  const fields=roleSections.BUILDER.flatMap(section=>section.fields);
  for(const key of ["logo","businessType","representative","designation","contactPhone","contactEmail","address"])
    assert.equal(fields.some(field=>field.key===key),false,key);
  assert.equal(roleSections.BUILDER.some(section=>section.title==="Representative"),false);
  assert.equal(fields.find(field=>field.key==="states")?.parent,"countries");
  assert.equal(fields.find(field=>field.key==="cities")?.parent,"states");
  assert.ok(fields.some(field=>field.key==="whatsapp"));
  assert.equal(fields.find(field=>field.key==="companyReference")?.required,true);
  assert.ok(roleSections.BUILDER.find(section=>section.title==="Account")?.fields.some(field=>field.key==="whatsapp"));
  assert.equal(roleSections.BUILDER.find(section=>section.title==="Company")?.fields.some(field=>field.key==="whatsapp"),false);
});

test("WhatsApp and RERA completion requirements follow the selected answers",()=>{
  const account={fullName:"Test builder",phone:"+919876540123",email:"test@example.invalid"};
  const missing=(values:Record<string,unknown>)=>completion("BUILDER",values,account).incompleteSections.flatMap(section=>section.missing);
  assert.ok(missing({reraRegistered:true}).includes("Registration number"));
  assert.equal(missing({reraRegistered:false}).includes("Registration number"),false);
  assert.ok(missing({useMobileForWhatsapp:true}).includes("WhatsApp number"));
  assert.equal(missing({useMobileForWhatsapp:false}).includes("WhatsApp number"),false);
});

test("dealer save and listing facets work in isolated local tenant",{skip:process.env.RUN_DEALER_FILTER_CHECK!=="1"},async()=>{
  assert.ok(["localhost","127.0.0.1"].includes(new URL(env.DATABASE_URL).hostname));
  const tenant=await prisma.tenant.create({data:{name:"Temporary dealer and filter verification"}});
  const previousTenant=env.PUBLIC_TENANT_ID;
  env.PUBLIC_TENANT_ID=tenant.id;
  try {
    const user=await prisma.user.create({data:{tenantId:tenant.id,role:"DEALER",fullName:"Temporary profile",email:randomUUID()+"@example.invalid",passwordHash:"test-only"}});
    const profile=await prisma.domainProfile.create({data:{userId:user.id,role:"DEALER",dealerProfile:{create:{establishedYear:2001}}}});
    const session={tenantId:tenant.id,userId:user.id,role:"DEALER" as const,sessionId:"test-session",name:user.fullName};
    const initial=await snapshot(prisma,profile.id,tenant.id);
    assert.equal(initial.values.establishedMonth,"2001-01");
    const agency=await saveSection(session,profile.id,"Agency",{establishedMonth:"2015-08"},initial.revision);
    assert.equal(agency.values.establishedMonth,"2015-08");
    assert.equal(agency.values.establishedYear,2015);
    const social=await saveSection(session,profile.id,"Social media",{instagramUrl:"https://instagram.com/example"},agency.revision);
    const served=await saveSection(session,profile.id,"Specializations",{
      locationsServed:[{kind:"locality",value:"Sector 3",country:"IN",context:"Panchkula",id:null}],
      specializations:["Residential Sale"],
    },social.revision);
    assert.equal((served.values.locationsServed as {value:string}[])[0]?.value,"Sector 3");
    await assert.rejects(()=>saveSection(session,profile.id,"Office",{latitude:30},served.revision));
    await assert.rejects(()=>saveSection(session,profile.id,"Office",{googleMapsUrl:"https://example.com"},served.revision));
    for(let index=0;index<25;index++){
      const listing=await prisma.workspaceItem.create({data:{
      tenantId:tenant.id,ownerId:user.id,collection:"PROPERTIES",status:"PUBLISHED",publicAt:new Date(),
      title:"Temporary verification listing "+index,
      data:{city:"Panchkula",locality:"Sector "+String(index).padStart(2,"0"),projectOrSociety:"Project "+String(index).padStart(2,"0"),countryCode:"IN",listingIntent:index<23?"SALE":"RENT",propertyType:index<2?"Apartment":"VILLA",amenities:index<2?["CUSTOM_TEST"]:[]},
      }});
      const builder=await prisma.domainProfile.create({data:{role:"BUILDER",
        user:{create:{tenantId:tenant.id,role:"BUILDER",fullName:"Temporary builder "+index,passwordHash:"test-only"}},
        builderProfile:{create:{brandName:"Builder "+String(index).padStart(2,"0")}},
      }});
      await prisma.property.create({data:{id:listing.id,tenantId:tenant.id,title:listing.title,
        builderProfileId:builder.id,addressVisibility:"PUBLIC",moderationState:"APPROVED",publicationState:"PUBLISHED",availability:"AVAILABLE",
      }});
    }
    await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection:"PROPERTIES",status:"PUBLISHED",publicAt:new Date(),title:"Same locality listing",data:{city:"Panchkula",locality:"Sector 00",listingIntent:"SALE",countryCode:"IN",propertyType:"APARTMENT",amenities:["CUSTOM_TEST"]}}});
    await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection:"PROPERTIES",status:"DRAFT",title:"Private draft",data:{city:"Panchkula",locality:"Sector 00",listingIntent:"SALE",amenities:["UNUSED_TEST"]}}});
    const query=(fields:object)=>propertyFacetQuery.parse({field:"localityName",city:"Panchkula",...fields});
    const first=await propertyFacetOptions(tenant.id,query({intent:"SALE"}));
    assert.equal(first.items.length,20);assert.equal(first.next,20);
    assert.equal(first.counts["Sector 00"],2);
    assert.equal(first.counts["Sector 01"],1);
    const second=await propertyFacetOptions(tenant.id,query({intent:"SALE",cursor:first.next}));
    assert.equal(second.items.length,3);assert.equal(second.next,null);
    assert.equal(new Set([...first.items,...second.items]).size,23);
    const searched=await propertyFacetOptions(tenant.id,query({q:"22"}));
    assert.deepEqual(searched.items,["Sector 22"]);
    assert.equal(searched.counts["Sector 22"],1);
    const types=await propertyFacetOptions(tenant.id,query({field:"propertyType",intent:"SALE"}));
    assert.equal(types.counts.APARTMENT,3);
    assert.equal(types.counts.VILLA,21);
    assert.equal((await propertyFacetOptions(tenant.id,query({city:"Unknown"}))).items.length,0);
    const builders=await propertyFacetOptions(tenant.id,query({field:"builderName"}));
    assert.equal(builders.items.length,20);assert.equal(builders.next,20);
    assert.equal((await propertyFacetOptions(tenant.id,query({field:"builderName",cursor:20}))).items.length,5);
    assert.deepEqual((await propertyFacetOptions(tenant.id,query({field:"builderName",q:"24"}))).items,["Builder 24"]);
    assert.equal((await propertyFacetOptions(tenant.id,query({field:"projectName"}))).items.length,20);
    const response=await request(app).get("/api/v1/public/properties/facet-options").query({field:"builderName",city:"Panchkula",cursor:20}).expect(200);
    assert.equal(response.body.data.items.length,5);
    assert.equal(response.body.data.counts["Builder 24"],1);
    const amenity=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"AMENITY",code:"CUSTOM_TEST",name:"Custom amenity"}});
    await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"AMENITY",code:"UNUSED_TEST",name:"Unused amenity"}});
    const firstListing=await prisma.workspaceItem.findFirstOrThrow({where:{tenantId:tenant.id,title:"Temporary verification listing 0"}});
    await prisma.propertyAmenity.create({data:{propertyId:firstListing.id,masterId:amenity.id}});
    const catalog=await request(app).get("/api/v1/public/properties/amenities").query({city:"Panchkula",intent:"SALE"}).expect(200);
    assert.deepEqual(catalog.body.data,[{code:"CUSTOM_TEST",name:"Custom amenity",count:3}]);
    const matching=await request(app).get("/api/v1/public/properties/search").query({city:"Panchkula",intent:"SALE",amenity:"CUSTOM_TEST"}).expect(200);
    assert.equal(matching.body.data.total,3);
    const empty=await request(app).get("/api/v1/public/properties/amenities").query({city:"Unknown"}).expect(200);
    assert.deepEqual(empty.body.data,[]);
    const rent=await request(app).get("/api/v1/public/properties/amenities").query({intent:"RENT"}).expect(200);
    assert.deepEqual(rent.body.data,[]);
    await prisma.domainProfile.update({where:{id:profile.id},data:{googleMapsUrl:"https://maps.google.com/?q=30.7,76.8"}});
    await prisma.profileFile.create({data:{profileId:profile.id,field:"cover",originalName:"office.webp",category:"IMAGE",visibility:"PUBLIC",mime:"image/webp",size:10,storageKey:"test-only-office"}});
    const publicProfile=await listingProfile(tenant.id,user.id);
    assert.equal(publicProfile?.office.mapUrl,"https://maps.google.com/?q=30.7,76.8");
    assert.equal(publicProfile?.office.images?.length,1);
    const accountPhoto="/api/v1/uploads/"+"a".repeat(64)+".webp";
    const legacyLogo="/api/v1/uploads/"+"b".repeat(64)+".webp";
    await prisma.user.update({where:{id:user.id},data:{profileLogoUrl:accountPhoto}});
    await prisma.domainProfile.update({where:{id:profile.id},data:{verification:"VERIFIED"}});
    await prisma.profileFile.create({data:{profileId:profile.id,field:"logo",originalName:"legacy.webp",category:"IMAGE",visibility:"PUBLIC",mime:"image/webp",size:10,storageKey:"test-only-legacy-logo"}});
    const legacy=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:user.id,collection:"DEALER_PROFILES",status:"VERIFIED",publicAt:new Date(),title:"Temporary dealer",data:{logoUrl:legacyLogo}}});
    assert.equal((await publicBusinessProfiles(tenant.id,"dealerProfiles",[user.id])).get(user.id)?.logo,accountPhoto);
    assert.equal((await publicPropertyPosters(tenant.id,[user.id])).get(user.id)?.logoUrl,accountPhoto);
    assert.equal((await listingProfile(tenant.id,user.id))?.logo,accountPhoto);
    const dealerCards=await request(app).get("/api/v1/public/dealers/search").expect(200);
    assert.equal(dealerCards.body.data.items.find((item:{id:string})=>item.id===legacy.id)?.data.logoUrl,accountPhoto);
    await prisma.user.update({where:{id:user.id},data:{profileLogoUrl:null}});
    assert.equal((await publicBusinessProfiles(tenant.id,"dealerProfiles",[user.id])).get(user.id)?.logo,null);
    assert.equal((await publicPropertyPosters(tenant.id,[user.id])).get(user.id)?.logoUrl,undefined);
    assert.equal((await listingProfile(tenant.id,user.id))?.logo,null);
    const builder=await prisma.domainProfile.findFirstOrThrow({where:{user:{tenantId:tenant.id},role:"BUILDER"},include:{user:true}});
    await prisma.user.update({where:{id:builder.userId},data:{profileLogoUrl:accountPhoto}});
    await prisma.domainProfile.update({where:{id:builder.id},data:{verification:"VERIFIED"}});
    await prisma.profileFile.create({data:{profileId:builder.id,field:"logo",originalName:"legacy-builder.webp",category:"IMAGE",visibility:"PUBLIC",mime:"image/webp",size:10,storageKey:"test-only-builder-logo"}});
    await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:builder.userId,collection:"PROPERTIES",status:"PUBLISHED",publicAt:new Date(),title:"Builder's published property",data:{city:"Other city",listingIntent:"SALE"}}});
    assert.equal((await publicBusinessProfiles(tenant.id,"builderProjects",[builder.userId])).get(builder.userId)?.logo,accountPhoto);
    assert.equal((await publicPropertyPosters(tenant.id,[builder.userId])).get(builder.userId)?.logoUrl,accountPhoto);
    assert.equal((await listingProfile(tenant.id,builder.userId))?.logo,accountPhoto);
    const top=await request(app).get("/api/v1/public/top-builders").expect(200);
    assert.equal(top.body.data.find((item:{id:string})=>item.id===builder.userId)?.logo,accountPhoto);
    await prisma.user.update({where:{id:builder.userId},data:{profileLogoUrl:null}});
    assert.equal((await publicBusinessProfiles(tenant.id,"builderProjects",[builder.userId])).get(builder.userId)?.logo,null);
    assert.equal((await listingProfile(tenant.id,builder.userId))?.logo,null);
    const country=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"COUNTRY",code:"IN",name:"India"}});
    const state=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"STATE",code:"IN-HARYANA",name:"Haryana",parentId:country.id}});
    const city=await prisma.masterItem.create({data:{tenantId:tenant.id,kind:"CITY",code:"PANCHKULA",name:"Panchkula",parentId:state.id}});
    await prisma.profileChoice.create({data:{profileId:builder.id,field:"cities",masterId:city.id}});
    const oldBuilder=await snapshot(prisma,builder.id,tenant.id);
    assert.deepEqual(oldBuilder.values.states,[state.id]);assert.deepEqual(oldBuilder.values.countries,[country.id]);
    const builderSession={...session,userId:builder.userId,role:"BUILDER" as const};
    const savedBuilder=await saveSection(builderSession,builder.id,"Company",{brandName:"Updated builder"},oldBuilder.revision);
    assert.equal(savedBuilder.values.brandName,"Updated builder");
    await prisma.user.update({where:{id:builder.userId},data:{phone:"+919876540123",phoneVerifiedAt:new Date()}});
    await assert.rejects(()=>saveSection(builderSession,builder.id,"Account",{useMobileForWhatsapp:true,whatsapp:null},savedBuilder.revision),/WhatsApp number is required/);
    await assert.rejects(()=>saveSection(builderSession,builder.id,"Account",{useMobileForWhatsapp:true,whatsapp:"+919876540124"},savedBuilder.revision),/verified mobile number/);
    const optedIn=await saveSection(builderSession,builder.id,"Account",{useMobileForWhatsapp:true,whatsapp:"+919876540123"},savedBuilder.revision);
    assert.equal(optedIn.values.useMobileForWhatsapp,true);
    assert.equal((await prisma.domainProfile.findUniqueOrThrow({where:{id:builder.id}})).useMobileForWhatsapp,true);
    const optedOut=await saveSection(builderSession,builder.id,"Account",{useMobileForWhatsapp:false,whatsapp:null},optedIn.revision);
    assert.equal(optedOut.values.whatsapp,null);assert.equal(optedOut.values.useMobileForWhatsapp,false);
    const notRegistered=await saveSection(builderSession,builder.id,"Registration",{reraRegistered:false,reraNumber:null},optedOut.revision);
    await assert.rejects(()=>saveSection(builderSession,builder.id,"Registration",{reraRegistered:true,reraNumber:null},notRegistered.revision),/RERA registration number/);
    const registered=await saveSection(builderSession,builder.id,"Registration",{reraRegistered:true,reraNumber:"HR-TEST-123"},notRegistered.revision);
    assert.equal(registered.values.reraNumber,"HR-TEST-123");
  } finally {
    env.PUBLIC_TENANT_ID=previousTenant;
    const ids=await prisma.domainProfile.findMany({where:{user:{tenantId:tenant.id}},select:{id:true}});
    await prisma.profileFile.deleteMany({where:{profileId:{in:ids.map(p=>p.id)}}});
    await prisma.property.deleteMany({where:{tenantId:tenant.id}});
    await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
    await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
    await prisma.user.deleteMany({where:{tenantId:tenant.id}});
    await prisma.tenant.delete({where:{id:tenant.id}});
  }
});
