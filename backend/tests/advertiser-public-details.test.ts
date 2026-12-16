import assert from "node:assert/strict";
import {test} from "node:test";
import {prisma} from "../src/database/prisma.js";
import {listingProfile} from "../src/workspace/listing-profile.js";

for(const role of ["BUILDER","DEALER"] as const)test(`${role} advertiser includes saved public details before verification without disclosing private documents or phone`,async t=>{
  const stub=(target:any,key:string,value:any)=>{const previous=target[key];target[key]=value;t.after(()=>{target[key]=previous;});};
  const common={about:"Complete saved business description",website:"https://example.test",whatsapp:"+919000000001",address:"Office 42, Sector 17, Chandigarh",localityText:"Sector 17",postalCode:"160017",establishedYear:2012,
    specializations:["Residential","Commercial"],reraRegistered:true,reraNumber:"RERA-123",reraAuthority:"State RERA",issueDate:"2024-01-15",expiryDate:"2028-01-15",facebookUrl:"https://facebook.com/example",instagramUrl:"https://instagram.com/example",linkedinUrl:"https://linkedin.com/company/example",youtubeUrl:"https://youtube.com/@example"};
  const detail=role==="BUILDER"?{...common,brandName:"Example Builders",legalName:"Example Builders Limited",completedProjects:12,ongoingProjects:3,companyReference:"CIN-123",contactEmail:"office@example.test"}:{...common,agencyName:"Example Realty",establishedMonth:"2012-06",yearsExperience:18,locationsServed:[{kind:"locality",value:"Sector 22"}]};
  stub(prisma.user,"findFirst",async()=>({fullName:"Account contact",role,profileLogoUrl:"https://example.test/account-logo.png",featuredAt:null,aboutMe:"Saved account bio",createdAt:new Date("2020-01-01")}));
  stub(prisma.workspaceItem,"findFirst",async()=>null);
  stub(prisma.domainProfile,"findMany",async()=>[]);
  stub(prisma.domainProfile,"findFirst",async(query:any)=>{
    if(query.select.user)return {user:{phone:"+919876540123"},dealerProfile:role==="DEALER"?{whatsapp:common.whatsapp}:null,builderProfile:role==="BUILDER"?{whatsapp:common.whatsapp}:null};
    assert.equal(query.where.verification.not,"SUSPENDED");assert.equal(query.select.files.where.visibility,"PUBLIC");assert.equal(query.select.files.where.field,"cover");
    assert.equal(query.select.builderProfile.select.taxReference,undefined);
    return {googleMapsUrl:null,verification:"NOT_SUBMITTED",choices:[{field:"cities",master:{name:"Mohali"}}],files:[],dealerProfile:role==="DEALER"?detail:null,builderProfile:role==="BUILDER"?detail:null};
  });
  stub(prisma,"$queryRaw",async()=>[
    {id:"property-1",title:"First property",city:"Chandigarh",locality:"Sector 17",intent:"SALE",cover:"https://example.test/1.jpg",media:["https://example.test/1.jpg","https://example.test/2.jpg","https://example.test/tour.mp4"],office:{images:[{url:"https://example.test/office.jpg"}]}},
    {id:"property-2",title:"Second property",city:"Chandigarh",locality:"Sector 22",intent:"RENT",cover:"https://example.test/3.jpg",media:["https://example.test/2.jpg","https://example.test/3.jpg"]},
  ]);
  const profile=await listingProfile("tenant-a","owner-a");assert.ok(profile);
  assert.equal(profile.verified,false);assert.equal(profile.about,common.about);assert.equal(profile.aboutMe,"Saved account bio");
  assert.equal(profile.website,common.website);assert.equal(profile.office.address,common.address);assert.equal(profile.office.images.length,1);
  assert.equal(profile.social?.instagram,common.instagramUrl);assert.equal(profile.registration?.number,"RERA-123");assert.equal(profile.registration?.expires,"2028-01-15");
  assert.equal(profile.establishedYear,2012);assert.ok(profile.cities.includes("Mohali"));assert.deepEqual(profile.gallery.map(photo=>photo.url),["https://example.test/1.jpg","https://example.test/2.jpg","https://example.test/3.jpg"]);
  assert.equal(profile.contact.phone,true);assert.equal(profile.contact.masked,"+*********123");assert.equal(JSON.stringify(profile).includes("+919876540123"),false);
  if(role==="BUILDER"){assert.equal(profile.legalName,"Example Builders Limited");assert.equal(profile.companyRegistration,"CIN-123");assert.equal(profile.completedProjects,12);assert.equal(profile.ongoingProjects,3);assert.equal(profile.businessEmail,"office@example.test");}
  else {assert.equal(profile.establishedMonth,"2012-06");assert.equal(profile.yearsExperience,18);}
});
