/** Read-only, local audit. Similar names are candidates for human review, never a merge decision. */
import {writeFile,readFile} from "node:fs/promises";
import {prisma} from "../src/database/prisma.js";
import assert from "node:assert/strict";

assert(["localhost","127.0.0.1","::1"].includes(new URL(process.env.DATABASE_URL!).hostname),"This audit is local only.");
const rows=await prisma.domainProfile.findMany({where:{role:{in:["DEALER","BUILDER"]}},orderBy:{id:"asc"},select:{
  id:true,userId:true,role:true,verification:true,revision:true,updatedAt:true,
  user:{select:{tenantId:true,fullName:true,role:true,status:true}},
  choices:{orderBy:[{field:"asc"},{masterId:"asc"}],select:{field:true,masterId:true,master:{select:{name:true,code:true}}}},
  dealerProfile:{select:{agencyName:true,specializations:true,address:true,locationsServed:true,yearsExperience:true,reraNumber:true,reraAuthority:true,website:true}},
  builderProfile:{select:{brandName:true,legalName:true,specializations:true,address:true,localityText:true,companyReference:true,reraNumber:true,reraAuthority:true,website:true}},
}});
const snapshot=JSON.stringify(rows);
if(process.argv.includes("--verify")){
  assert.equal(snapshot,await readFile("tmp/business-profiles-before.json","utf8"));
  console.log(`PASS all ${rows.length} original business identities, attributes, choices and revisions unchanged.`);
}else{
  await writeFile("tmp/business-profiles-before.json",snapshot);
  const normalized=(value:string)=>value.toLowerCase().replace(/&/g,"and").replace(/[^\p{L}\p{N}]/gu,"");
  const builders=rows.filter(row=>row.role==="BUILDER"),groups=new Map<string,typeof builders>();
  const published=await prisma.workspaceItem.findMany({where:{ownerId:{in:builders.map(row=>row.userId)},collection:{in:["PROPERTIES","BUILDER_PROJECTS"]},status:"PUBLISHED",publicAt:{not:null}},select:{id:true,ownerId:true,data:true,builderProject:{select:{cityName:true}}}});
  for(const row of builders){const name=row.builderProfile?.brandName||row.user.fullName;const group=row.user.tenantId+":"+normalized(name);groups.set(group,[...(groups.get(group)??[]),row]);}
  const candidates=[...groups.values()].filter(group=>group.length>1).map(group=>{
    const shared=(values:(string|null|undefined)[])=>{const filled=values.filter((value):value is string=>Boolean(value?.trim())).map(value=>normalized(value));return filled.length===group.length&&new Set(filled).size===1;};
    return {names:group.map(row=>row.builderProfile?.brandName||row.user.fullName),profileIds:group.map(row=>row.id),accountIds:group.map(row=>row.userId),
      cities:group.map(row=>[...new Set([...row.choices.filter(choice=>["city","cities"].includes(choice.field)).map(choice=>choice.master.name),...published.filter(item=>item.ownerId===row.userId).flatMap(item=>{const data=item.data as Record<string,unknown>;return typeof data.city==="string"?[data.city]:item.builderProject?.cityName?[item.builderProject.cityName]:[];})])]),
      publishedListingIds:group.map(row=>published.filter(item=>item.ownerId===row.userId).map(item=>item.id)),
      evidence:{sameLegalName:shared(group.map(row=>row.builderProfile?.legalName)),sameCompanyReference:shared(group.map(row=>row.builderProfile?.companyReference)),sameReraNumberAndAuthority:shared(group.map(row=>row.builderProfile?.reraNumber&&row.builderProfile.reraAuthority?row.builderProfile.reraAuthority+":"+row.builderProfile.reraNumber:null)),sameWebsite:shared(group.map(row=>row.builderProfile?.website)),sameOfficeAddress:shared(group.map(row=>row.builderProfile?.address))},
      decision:"Unverified similarity only. Preserve accounts, branches and listings; identity verification and explicit approval required before any merge."};
  });
  const report={dealerProfiles:rows.filter(row=>row.role==="DEALER").length,builderProfiles:builders.length,nameSimilarityGroups:candidates.length,candidates};
  await writeFile("tmp/business-profile-identity-audit.json",JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}
await prisma.$disconnect();
