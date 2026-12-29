import assert from "node:assert/strict";
import {test,type TestContext} from "node:test";
import {prisma} from "../src/database/prisma.js";
import {publicBuilderCardDetails, publicDealerCardDetails} from "../src/profiles/dealer-cards.js";

function stubRatings(t:TestContext){
  const original=prisma.advertiserReview.groupBy;
  Object.assign(prisma.advertiserReview,{groupBy:async()=>[]});
  t.after(()=>{Object.assign(prisma.advertiserReview,{groupBy:original});});
}

test("dealer cards use public profile covers and published listing counts, without exposing contacts",async t=>{
  stubRatings(t);
  const queries:any[]=[];
  function stub(target:any,key:string,replacement:any){const original=target[key];target[key]=replacement;t.after(()=>{target[key]=original;});}
  stub(prisma.domainProfile,"findMany",async(query:any)=>{
    queries.push(query);
    return [{userId:"dealer-a",files:[{id:"account-cover"}],dealerProfile:{agencyName:"City Realty",yearsExperience:15,
      locationsServed:[{kind:"city",value:"Chandigarh"},{kind:"locality",value:"Sector 17"},{kind:"city",value:"Chandigarh"}]}}];
  });
  stub(prisma,"$queryRaw",async(query:any)=>{
    queries.push(query);
    return [{ownerId:"dealer-a",total:83,sale:48,rent:35}];
  });
  assert.equal((await publicDealerCardDetails("tenant-a",[])).size,0);assert.equal(queries.length,0);
  const cards=await publicDealerCardDetails("tenant-a",["dealer-a","dealer-a","dealer-b"]);
  assert.deepEqual(cards.get("dealer-a"),{coverUrl:"/api/v1/profiles/files/account-cover",coverSource:"profile",agencyName:"City Realty",yearsExperience:15,
    locations:["Chandigarh","Sector 17"],propertyCount:83,saleCount:48,rentCount:35});
  assert.deepEqual(cards.get("dealer-b"),{locations:[],propertyCount:0,saleCount:0,rentCount:0});
  assert.deepEqual(queries[0].where.user,{tenantId:"tenant-a",role:"DEALER",status:"ACTIVE"});
  assert.deepEqual(queries[0].select.files.where,{field:"cover",visibility:"PUBLIC",category:"IMAGE"});
  assert.equal(queries[0].select.dealerProfile.select.contactPhone,undefined);
  const sql=queries[1].strings.join(" ");
  assert.ok(sql.includes("w.status='PUBLISHED'"));assert.ok(sql.includes('w."publicAt" IS NOT NULL'));
  assert.ok(sql.includes("'RENT','LEASE'"));assert.deepEqual(queries[1].values,["tenant-a","dealer-a","dealer-b"]);
});

test("builder cards use account cover, brand, operating cities and published transaction counts",async t=>{
  stubRatings(t);
  const find=prisma.domainProfile.findMany,query=prisma.$queryRaw;
  t.after(()=>{prisma.domainProfile.findMany=find;prisma.$queryRaw=query;});
  prisma.domainProfile.findMany=(async(input:any)=>{
    assert.equal(input.where.role,"BUILDER");assert.equal(input.where.user.tenantId,"tenant-b");
    assert.deepEqual(input.select.files.where,{field:"cover",visibility:"PUBLIC",category:"IMAGE"});
    return [{userId:"builder-a",files:[{id:"builder-cover"}],builderProfile:{brandName:"City Homes",establishedYear:new Date().getUTCFullYear()-12},choices:[{master:{name:"Chandigarh"}}]}];
  }) as any;
  prisma.$queryRaw=(async()=>[{ownerId:"builder-a",total:93,sale:75,rent:18}]) as any;
  assert.deepEqual((await publicBuilderCardDetails("tenant-b",["builder-a"])).get("builder-a"),{
    coverUrl:"/api/v1/profiles/files/builder-cover",coverSource:"profile",agencyName:"City Homes",yearsExperience:12,locations:["Chandigarh"],propertyCount:93,saleCount:75,rentCount:18,
  });
});

test("cards use actual published imagery and locations when profile cover and served areas are missing",async t=>{
  stubRatings(t);
  const find=prisma.domainProfile.findMany,query=prisma.$queryRaw;
  t.after(()=>{prisma.domainProfile.findMany=find;prisma.$queryRaw=query;});
  prisma.domainProfile.findMany=(async()=>[{userId:"dealer-a",files:[],dealerProfile:{agencyName:"City Realty",whatsapp:"+91 98765 40123"}}]) as any;
  prisma.$queryRaw=(async()=>[{ownerId:"dealer-a",total:4,sale:3,rent:1,propertyCover:"https://example.test/published-property.jpg",cities:["Chandigarh"],localities:["Sector 17","Sector 22"]}]) as any;
  const card=(await publicDealerCardDetails("tenant-a",["dealer-a"])).get("dealer-a")!;
  assert.equal(card.coverUrl,"https://example.test/published-property.jpg");assert.equal(card.coverSource,"property");
  assert.deepEqual(card.locations,["Sector 17","Sector 22","Chandigarh"]);
  assert.equal(card.whatsappHref,"https://wa.me/919876540123");assert.equal(card.yearsExperience,undefined);
});

test("featured contact capabilities match actual channels without exposing private numbers",async t=>{
  stubRatings(t);
  const find=prisma.domainProfile.findMany,query=prisma.$queryRaw,profile=prisma.domainProfile.findFirst,business=prisma.workspaceItem.findFirst;
  t.after(()=>{prisma.domainProfile.findMany=find;prisma.$queryRaw=query;prisma.domainProfile.findFirst=profile;prisma.workspaceItem.findFirst=business;});
  prisma.domainProfile.findMany=(async()=>[]) as any;
  const ids=["phone-only","whatsapp-only","both","neither"];
  prisma.$queryRaw=(async()=>ids.map(ownerId=>({ownerId,total:2,sale:2,rent:0,contactListings:[{id:ownerId+"-newest",shareContactWithEnquirers:false},{id:ownerId+"-listing",shareContactWithEnquirers:true,
    contactPhone:ownerId==="both"?"+919876540123":undefined,whatsappPhone:ownerId==="whatsapp-only"?"+919876540456":undefined}]}))) as any;
  prisma.workspaceItem.findFirst=(async(input:any)=>{
    assert.equal(input.where.tenantId,"tenant-contacts");
    return input.where.ownerId==="both"?{data:{whatsappPhone:"+919876540789"}}:null;
  }) as any;
  prisma.domainProfile.findFirst=(async(input:any)=>{
    assert.equal(input.where.user.tenantId,"tenant-contacts");
    return {user:{phone:input.where.userId==="phone-only"?"+919876540123":null}};
  }) as any;
  const cards=await publicDealerCardDetails("tenant-contacts",ids);
  for(const id of ids){
    assert.deepEqual(cards.get(id)?.contact,{id:id+(["phone-only","neither"].includes(id)?"-newest":"-listing"),advertiserId:id,phone:["phone-only","both"].includes(id),whatsapp:["whatsapp-only","both"].includes(id)});
    assert.equal(JSON.stringify(cards.get(id)).includes("987654"),false);
  }
});
