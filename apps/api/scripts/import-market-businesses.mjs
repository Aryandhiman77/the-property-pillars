/**
 * Dry run by default. From apps/api:
 * node --env-file=../../.env --import tsx scripts/import-market-businesses.mjs [--apply]
 * Creates only missing sourced records; preserves existing content and moderation.
 */
import {readFile,writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {syncMaterialProduct} from "../src/materials/product.ts";
import {ensureCatalog,masterSeed,masterCode} from "../src/profiles/masters.ts";
import {seedSpecifications} from "../src/materials/specifications.ts";
import {findDeliveryCities} from "../src/locations/delivery-cities.ts";
import {sourceId} from "./market-business-normalize.mjs";

const folder=new URL("../../../seed-data/professionals-materials/",import.meta.url);
export async function importMarketBusinesses({batch, apply=false, tenantId=env.PUBLIC_TENANT_ID}) {
const report={applied:apply,createdProfiles:[],createdDirectoryProfiles:[],createdMaterials:[],createdServices:[],existingProfiles:[],existingListings:[],skipped:[],errors:[]};
const clean=v=>Object.fromEntries(Object.entries(v).filter(([,v])=>v!=null));
async function cityReferences(tx,p){
  if(!p.city)return null;
  let found=findDeliveryCities(p.city,"IN",p.state);
  if(!found.length)for(const part of p.city.split(",").map(s=>s.trim()).reverse()){
    found=findDeliveryCities(part,"IN",p.state);if(found.length)break;
  }
  if(found.length!==1)return null;
  const city=found[0],country=masterSeed(tenantId,"COUNTRY","IN","India");
  const state=masterSeed(tenantId,"STATE","IN-"+masterCode(city.region),city.region,country.id);
  const place=masterSeed(tenantId,"CITY",city.id,city.name,state.id);
  if(apply)await tx.masterItem.createMany({data:[country,state,place],skipDuplicates:true});
  return {country,state,place};
}
try {
  if(apply){
    await prisma.tenant.findUniqueOrThrow({where:{id:tenantId}});
    await ensureCatalog(tenantId);
    await prisma.$transaction(tx=>seedSpecifications(tx,tenantId));
  }
  for(const reg of batch.registrations){
    const p=reg.profile,ownerId="seed-"+p.id;
    if(!["VENDOR","PROFESSIONAL"].includes(p.role)||p.countryCode!=="IN"||/new york/i.test(p.discoveryRegion)||(!p.mobile&&!p.email)||!reg.listings.length||!reg.listings.every(l=>l.evidence?.url&&l.evidence.text&&l.id&&l.category)){
      report.skipped.push({name:p.displayName,reason:"Region, contact or offering evidence missing"});continue;
    }
    try{
      const result=await prisma.$transaction(async tx=>{
        const out={createdProfiles:[],createdDirectoryProfiles:[],createdMaterials:[],createdServices:[],existingProfiles:[],existingListings:[],skipped:[]};
        const account=await tx.user.findUnique({where:{id:ownerId},include:{domainProfiles:{where:{role:p.role}},_count:{select:{sessions:true}}}});
        const contactOwners=await tx.user.findMany({where:{OR:[...(p.mobile?[{phone:p.mobile}]:[]),...(p.email?[{email:{equals:p.email,mode:"insensitive"}}]:[])]},select:{id:true}});
        const contactOwner=contactOwners.find(owner=>owner.id!==ownerId);
        if(contactOwner){out.skipped.push({name:p.displayName,reason:"Contact already belongs to another account",existingAccountId:contactOwner.id});return out;}
        if(account&&(account.tenantId!==tenantId||account.role!==p.role||account.status!=="ACTIVE"||account.passwordHash||account.phoneVerifiedAt||account.emailVerifiedAt||account._count.sessions||account.domainProfiles.some(d=>d.revision>0))){
          out.skipped.push({name:p.displayName,reason:"Existing or claimed account requires manual review"});return out;
        }
        const existing=await tx.workspaceItem.findMany({where:{tenantId,ownerId},select:{id:true}});
        if(account)out.existingProfiles.push(ownerId);
        else{
          if(apply)await tx.user.create({data:clean({id:ownerId,tenantId,role:p.role,fullName:p.displayName,phone:p.mobile,email:p.email,aboutMe:p.about,profileLocation:p.city,profileLogoUrl:p.logoUrl})});
          out.createdProfiles.push(ownerId);
        }
        const profileId=account?.domainProfiles[0]?.id??sourceId("sourced-profile-",ownerId);
        const relation=p.role==="VENDOR"?"vendorProfile":"professionalProfile";
        const fields=p.role==="VENDOR"?clean({businessName:p.displayName,about:p.about,website:p.website,whatsapp:p.whatsapp,postalCode:p.postalCode,address:p.address,latitude:p.latitude,longitude:p.longitude}):
          clean({practiceName:p.displayName,about:p.about,website:p.website,whatsapp:p.whatsapp});
        if(apply)await tx.domainProfile.upsert({where:{userId_role:{userId:ownerId,role:p.role}},update:{},create:{id:profileId,userId:ownerId,role:p.role,[relation]:{create:fields}}});
        if(apply && !await tx[relation].findUnique({where:{profileId}}))await tx[relation].create({data:{profileId,...fields}});
        const city=await cityReferences(tx,p),choices=[];
        if(city)for(const field of ["country","state",p.role==="VENDOR"?"city":"citiesServed"])
          choices.push({profileId,field,masterId:field==="country"?city.country.id:field==="state"?city.state.id:city.place.id});
        const sourceBusiness={source:p.sourceKind,sourceIdentity:p.sourceIdentity,sourceUrl:p.sourceUrl,website:p.website,contacts:p.contacts,capturedAt:batch.capturedAt,
          office:{address:p.address,latitude:p.latitude,longitude:p.longitude,registered:false,imageUrls:p.officeImageUrls},openingHours:p.openingHours,missingFields:p.missingFields};
        if(p.role==="PROFESSIONAL"){
          const directoryId=sourceId("maps-professional-",ownerId);
          if(!existing.some(x=>x.id===directoryId)){
            const data=clean({serviceType:reg.listings[0].category,city:p.city,serviceAreas:[],phone:p.mobile,email:p.email,whatsappPhone:p.whatsapp,logoUrl:p.logoUrl,website:p.website,sourceBusiness,
              offeredServices:reg.listings.map(l=>({name:l.serviceName,sourceUrl:l.evidence.url})),countryCode:"IN",state:p.state});
            if(apply)await tx.workspaceItem.create({data:{id:directoryId,tenantId,ownerId,collection:"SERVICE_PROFILES",title:p.displayName,description:p.about,status:"PUBLISHED",publicAt:new Date(),data}});
            out.createdDirectoryProfiles.push(directoryId);
          }else out.existingListings.push(directoryId);
          for(const service of reg.listings){
            const category=await tx.masterItem.findFirst({where:{tenantId,kind:"PROFESSIONAL_CATEGORY",name:service.category}});
            if(category)choices.push({profileId,field:"category",masterId:category.id});
            if(await tx.professionalService.findUnique({where:{id:service.id}})){out.existingListings.push(service.id);continue;}
            if(apply)await tx.professionalService.create({data:clean({id:service.id,profileId,tenantId,name:service.serviceName,categoryId:category?.id,summary:service.serviceName+" — "+p.displayName,description:p.about,status:"PUBLISHED"})});
            out.createdServices.push(service.id);
          }
        }else for(const product of reg.listings){
          const category=await tx.masterItem.findFirst({where:{tenantId,kind:"MATERIAL_CATEGORY",code:product.category}});
          if(!category)throw Error("Unknown product category "+product.category);
          choices.push({profileId,field:"categories",masterId:category.id});
          if(existing.some(x=>x.id===product.id)){out.existingListings.push(product.id);continue;}
          const data=clean({...product.data,category:product.category,summary:product.description,photoEnquiryPhone:p.mobile,sourceBusiness,
            sourceListing:{...product.evidence,missingFields:product.missingFields},city:p.city,state:p.state,countryCode:"IN"});
          if(apply){
            const row=await tx.workspaceItem.create({data:{id:product.id,tenantId,ownerId,collection:"MATERIAL_PRODUCTS",title:product.title,description:product.description,status:"PUBLISHED",publicAt:new Date(),data,searchPrice:product.data.indicativePrice??null}});
            await syncMaterialProduct(tx,row,true);
          }
          out.createdMaterials.push(product.id);
        }
        if(apply&&choices.length)await tx.profileChoice.createMany({data:choices,skipDuplicates:true});
        return out;
      },{timeout:35000});
      for(const key of Object.keys(result))report[key].push(...result[key]);
    }catch(error){report.errors.push({name:p.displayName,reason:error.message});}
  }
  return report;
} catch(error) { throw error; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const batch=JSON.parse(await readFile(new URL("registration.json",folder),"utf8"));
    const report=await importMarketBusinesses({batch,apply:process.argv.includes("--apply")});
    await writeFile(new URL(report.applied?"import-report.json":"import-preview.json",folder),JSON.stringify(report,null,2)+"\n");
    console.log(JSON.stringify(Object.fromEntries(Object.entries(report).map(([k,v])=>[k,Array.isArray(v)?v.length:v]))));
    if(report.errors.length)process.exitCode=1;
  }finally{await prisma.$disconnect();}
}

