/** Export only sourced seed accounts and their listings, never sessions, passwords or enquiries. */
import {readFile,writeFile} from "node:fs/promises";
import {gzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {sourceId} from "./market-business-normalize.mjs";
import {parsePhoneNumberFromString} from "libphonenumber-js/max";

export const detailModel={OWNER:"ownerProfile",DEALER:"dealerProfile",BUILDER:"builderProfile",VENDOR:"vendorProfile",PROFESSIONAL:"professionalProfile"};
export const listingCollections=["PROPERTIES","BUILDER_PROJECTS","DEALER_PROFILES","MATERIAL_PRODUCTS","SERVICE_PROFILES"];
export function requestedRegion(item) {
  const data=item.data??{};
  return data.countryCode!=="US" && !/new york|\bnyc\b/i.test([data.city,data.cityName,data.sourceDetails?.cityName].filter(Boolean).join(" "));
}
export function eligibleAccount(user,items) {
  const email=typeof user.email==="string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email) && !/@(?:example\.(?:com|org|net|invalid)|[^@]*\.invalid)$/i.test(user.email);
  const number=typeof user.phone==="string" && parsePhoneNumberFromString(user.phone,"IN")?.isValid();
  return user.id.startsWith("seed-") && !!detailModel[user.role] && !!(number||email) && items.length>0;
}
/** Consolidate only proven duplicate businesses within the export, never unrelated VPS accounts. */
export function mergeRegistrations(rows) {
  const out=[];
  const complete=(keep,alias)=>({...alias,...Object.fromEntries(Object.entries(keep).filter(([,v])=>v!=null&&v!==""&&!(Array.isArray(v)&&!v.length)))});
  const site=r=>{try{return new URL(r.detail.website).hostname.toLowerCase().replace(/^www\./,"");}catch{return "";}};
  const same=(a,b)=>a.user.role===b.user.role && a.user.fullName.trim().toLowerCase()===b.user.fullName.trim().toLowerCase() &&
    site(a)&&site(a)===site(b)&&((a.user.phone&&a.user.phone===b.user.phone)||(a.user.email&&a.user.email===b.user.email));
  const replace=(value,oldId,newId)=>{
    if(typeof value==="string")return value===oldId?newId:value===oldId.replace(/^seed-account-/,"")?newId.replace(/^seed-account-/,""):value;
    if(Array.isArray(value))return value.map(v=>replace(v,oldId,newId));
    if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,replace(v,oldId,newId)]));
    return value;
  };
  for(const row of rows){
    const index=out.findIndex(r=>same(r,row));
    if(index<0){out.push(row);continue;}
    const prior=out[index];
    const [keep,alias]=row.contactOrigin==="ACCOUNT"&&prior.contactOrigin!=="ACCOUNT"?[row,prior]:[prior,row];
    const moved=alias.items.map(item=>({...item,data:replace(item.data,alias.user.id,keep.user.id)}));
    out[index]={...keep,user:complete(keep.user,alias.user),detail:complete(keep.detail,alias.detail),
      domain:alias.domain?.verification==="VERIFIED"?{...keep.domain,verification:"VERIFIED"}:keep.domain,
      aliases:[...(keep.aliases??[]),alias.user.id,...(alias.aliases??[])],
      choices:[...new Map([...keep.choices,...alias.choices].map(c=>[c.field+"|"+c.masterId,c])).values()],
      items:[...keep.items,...moved],services:[...(keep.services??[]),...(alias.services??[])]};
  }
  return out;
}

export async function exportMarketplaceSeed() {
  const users=await prisma.user.findMany({where:{tenantId:env.PUBLIC_TENANT_ID,id:{startsWith:"seed-"},role:{in:Object.keys(detailModel)},status:"ACTIVE"},
    select:{id:true,fullName:true,role:true,phone:true,email:true,aboutMe:true,profileLocation:true,profileLogoUrl:true,featuredAt:true,createdAt:true},
    orderBy:{id:"asc"}});
  const registrations=[],excluded=[];
  for(const user of users){
    const items=(await prisma.workspaceItem.findMany({where:{tenantId:env.PUBLIC_TENANT_ID,ownerId:user.id,collection:{in:listingCollections}},orderBy:{id:"asc"},
      select:{id:true,collection:true,title:true,description:true,status:true,data:true,publicAt:true,featuredAt:true,searchPrice:true,pricePerSqft:true}})).filter(requestedRegion);
    const domain=await prisma.domainProfile.findUnique({where:{userId_role:{userId:user.id,role:user.role}}});
    const detail=domain?await prisma[detailModel[user.role]].findUnique({where:{profileId:domain.id}}):null;
    const contactOrigin=user.phone?"ACCOUNT":"SOURCED_PUBLISHER";
    if(user.email && /@(?:example\.(?:com|org|net|invalid)|[^@]*\.invalid)$/i.test(user.email))user.email=null;
    const sourcedPhones=[user.phone,detail?.contactPhone,...items.flatMap(item=>(item.data?.sourceListing?.relatedBusinessContacts??[])
      .filter(c=>"seed-account-"+c.profileId===user.id).map(c=>c.phone))];
    user.phone=sourcedPhones.map(value=>typeof value==="string"?parsePhoneNumberFromString(value,"IN"):null).find(p=>p?.isValid())?.number??null;
    if(!eligibleAccount(user,items)){excluded.push({id:user.id,reason:"Missing real contact/listing, unsupported role or excluded region"});continue;}
    const choices=domain?await prisma.profileChoice.findMany({where:{profileId:domain.id},select:{field:true,master:{select:{id:true}}}}):[];
    const {profileId,...fields}=detail??{};
    registrations.push({user,contactOrigin,domain:domain?{id:domain.id,verification:domain.verification}:null,detail:fields,
      choices:choices.map(c=>({field:c.field,masterId:c.master.id})),items,
      services:user.role==="PROFESSIONAL"&&domain?await prisma.professionalService.findMany({where:{profileId:domain.id}}):[]});
  }
  const masters=await prisma.masterItem.findMany({where:{tenantId:env.PUBLIC_TENANT_ID},orderBy:{id:"asc"}});
  const specifications=await prisma.productSpecificationDefinition.findMany({where:{tenantId:env.PUBLIC_TENANT_ID},orderBy:{id:"asc"}});
  const businesses=JSON.parse(await readFile(new URL("../../../seed-data/professionals-materials/registration.json",import.meta.url),"utf8"));
  const consolidated=mergeRegistrations(registrations);
  const bundle={version:1,id:sourceId("market-bundle-",new Date().toISOString()),exportedAt:new Date().toISOString(),sourceTenantId:env.PUBLIC_TENANT_ID,
    exclusions:["New York City","accounts without a contact","accounts without a listing","credentials, sessions, enquiries and private uploads"],
    masters,specifications,registrations:consolidated,businesses};
  const data=Buffer.from(JSON.stringify(bundle));
  const zipped=gzipSync(data,{level:9}),target=new URL("../data/marketplace-seed.json.gz",import.meta.url);
  await writeFile(target,zipped);
  const summary={version:1,exportedAt:bundle.exportedAt,sha256:createHash("sha256").update(zipped).digest("hex"),compressedBytes:zipped.length,
    existingProfiles:consolidated.length,existingListings:consolidated.reduce((s,r)=>s+r.items.length,0),
    newBusinessProfiles:businesses.registrations.length,newMaterialListings:businesses.registrations.filter(r=>r.profile.role==="VENDOR").reduce((s,r)=>s+r.listings.length,0),
    newProfessionalServices:businesses.registrations.filter(r=>r.profile.role==="PROFESSIONAL").reduce((s,r)=>s+r.listings.length,0),
    excludedAccounts:excluded.length,mergedAliases:registrations.length-consolidated.length,roles:consolidated.reduce((out,r)=>(out[r.user.role]=(out[r.user.role]??0)+1,out),{})};
  await writeFile(new URL("../data/marketplace-seed.manifest.json",import.meta.url),JSON.stringify(summary,null,2)+"\n");
  console.log(JSON.stringify(summary));
  return summary;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  try{await exportMarketplaceSeed();}finally{await prisma.$disconnect();}
}

