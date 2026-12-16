import {readFile,mkdir,writeFile} from "node:fs/promises";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {masterSeed} from "../src/profiles/masters.ts";
import {seedLocationCatalog} from "../src/seeding/locations.ts";
import {syncProperty} from "../src/properties/domain.ts";
import {propertyPricePerSqft} from "../src/workspace/search-filters.ts";
import {syncMaterialProduct} from "../src/materials/product.ts";
import {importProject} from "../src/projects/legacy.ts";
import {importMarketBusinesses} from "./import-market-businesses.mjs";
import {detailModel,listingCollections,requestedRegion,eligibleAccount} from "./export-marketplace-seed.mjs";
import {sourceId} from "./market-business-normalize.mjs";

export function remapReferences(value,ids) {
  if(typeof value==="string")return ids.get(value)??value;
  if(Array.isArray(value))return value.map(v=>remapReferences(v,ids));
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([k,v])=>[ids.get(k)??k,remapReferences(v,ids)]));
  return value;
}
export function fillMissing(existing,source) {
  return Object.fromEntries(Object.entries(source).filter(([key,value])=>value!=null && value!=="" && !(Array.isArray(value)&&!value.length) &&
    (existing[key]==null||existing[key]===""||Array.isArray(existing[key])&&!existing[key].length)));
}
export function validateBundle(bundle) {
  if(bundle?.version!==1||!Array.isArray(bundle.registrations)||!Array.isArray(bundle.masters)||!Array.isArray(bundle.specifications)||!Array.isArray(bundle.businesses?.registrations))
    throw Error("Unsupported seed bundle. Run seed:export from the current source.");
  const identities=new Set(),items=new Set();
  for(const r of bundle.registrations) {
    if(!eligibleAccount(r.user,r.items,bundle.scope==="CURRENT_CATALOGUE")||r.items.some(i=>!listingCollections.includes(i.collection)||(bundle.scope!=="CURRENT_CATALOGUE"&&!requestedRegion(i))))throw Error("Invalid seed registration "+r.user?.id);
    if((r.files??[]).some(file=>file.visibility!=="PUBLIC"||!/^[a-zA-Z0-9_-]+$/.test(file.storageKey)))throw Error("Invalid public profile file");
    if((r.projects??[]).some(project=>r.user.role!=="BUILDER"||!r.items.some(item=>item.id===project.id&&item.collection==="BUILDER_PROJECTS")))throw Error("Project ownership is invalid");
    if(identities.has(r.user.id))throw Error("Duplicate seed account "+r.user.id);
    identities.add(r.user.id);
    for(const item of r.items){if(items.has(item.id))throw Error("Duplicate listing "+item.id);items.add(item.id);}
  }
}

async function importCatalog(bundle,tenantId) {
  const ids=new Map(),existing=await prisma.masterItem.findMany({where:{tenantId},select:{id:true,kind:true,code:true}});
  const known=new Map(existing.map(m=>[m.kind+"|"+m.code,m.id]));
  for(const row of bundle.masters)ids.set(row.id,known.get(row.kind+"|"+row.code)??masterSeed(tenantId,row.kind,row.code,row.name).id);
  const pending=[...bundle.masters],ready=new Set(existing.map(r=>r.id));
  while(pending.length){
    let progress=false;
    for(let i=pending.length-1;i>=0;i--){
      const row=pending[i],id=ids.get(row.id),parentId=row.parentId?ids.get(row.parentId):null;
      if(row.parentId&&!parentId)throw Error("Missing catalogue parent "+row.parentId);
      if(parentId&&!ready.has(parentId))continue;
      if(!ready.has(id))await prisma.masterItem.create({data:{...row,id,tenantId,parentId}});
      ready.add(id);pending.splice(i,1);progress=true;
    }
    if(!progress)throw Error("Cyclic catalogue dependencies");
  }
  for(const row of bundle.specifications){
    const categoryId=ids.get(row.categoryId),subcategoryId=row.subcategoryId?ids.get(row.subcategoryId):null;
    if(!categoryId||row.subcategoryId&&!subcategoryId)throw Error("Unresolved specification category");
    const match=await prisma.productSpecificationDefinition.findFirst({where:{tenantId,categoryId,subcategoryId,name:row.name}});
    const id=match?.id??createHash("sha256").update(JSON.stringify([tenantId,categoryId,row.name])).digest("hex");
    ids.set(row.id,id);
    if(!match)await prisma.productSpecificationDefinition.create({data:{...row,id,tenantId,categoryId,subcategoryId}});
  }
  return ids;
}

export async function seedMarketplace(bundle,{tenantId=env.PUBLIC_TENANT_ID,apply=false}={}) {
  validateBundle(bundle);
  const report={bundleId:bundle.id,tenantId,applied:apply,createdProfiles:[],enrichedProfiles:[],createdListings:[],existingListings:[],skipped:[],errors:[]};
  if(!apply) {
    report.preview={profiles:bundle.registrations.length,items:bundle.registrations.reduce((s,r)=>s+r.items.length,0),businesses:bundle.businesses.registrations.length};
    return report;
  }
  await prisma.tenant.upsert({where:{id:tenantId},update:{},create:{id:tenantId,name:"The Property Pillar"}});
  report.locations=await seedLocationCatalog(tenantId);
  const references=await importCatalog(bundle,tenantId);
  for(const source of bundle.registrations) {
    try{
      const changes=await prisma.$transaction(async tx=>{
        const out={createdProfiles:[],enrichedProfiles:[],createdListings:[],existingListings:[],skipped:[]};
        const {user}=source;
        const current=await tx.user.findUnique({where:{id:user.id}});
        const contacts=await tx.user.findMany({where:{OR:[...(user.phone?[{phone:user.phone}]:[]),...(user.email?[{email:{equals:user.email,mode:"insensitive"}}]:[])]},select:{id:true}});
        if(contacts.some(c=>c.id!==user.id)||current&&(current.tenantId!==tenantId||current.role!==user.role||current.status!=="ACTIVE")){
          out.skipped.push({id:user.id,reason:"Contact, role, tenant or account status conflict"});return out;
        }
        const collisions=await tx.workspaceItem.findMany({where:{id:{in:source.items.map(i=>i.id)}}});
        if(collisions.some(i=>i.tenantId!==tenantId||i.ownerId!==user.id||i.collection!==source.items.find(s=>s.id===i.id).collection)){
          out.skipped.push({id:user.id,reason:"Listing already belongs to another account"});return out;
        }
        if(!current){await tx.user.create({data:{...user,tenantId}});out.createdProfiles.push(user.id);}
        else{
          const {featuredAt: _sourceFeatured,createdAt: _sourceCreated,...editable}=user;
          const missing=fillMissing(current,editable);
          if(Object.keys(missing).length){await tx.user.update({where:{id:user.id},data:missing});out.enrichedProfiles.push(user.id);}
        }
        const existingProfile=await tx.domainProfile.findUnique({where:{userId_role:{userId:user.id,role:user.role}}});
        const domain=existingProfile??await tx.domainProfile.create({data:{id:sourceId("portable-profile-",user.id),userId:user.id,role:user.role,
          verification:source.domain?.verification??"NOT_SUBMITTED",googleMapsUrl:source.domain?.googleMapsUrl,useMobileForWhatsapp:source.domain?.useMobileForWhatsapp,[detailModel[user.role]]:{create:remapReferences(source.detail,references)}}});
        if(existingProfile){const missing=fillMissing(existingProfile,{googleMapsUrl:source.domain?.googleMapsUrl,useMobileForWhatsapp:source.domain?.useMobileForWhatsapp});if(Object.keys(missing).length)await tx.domainProfile.update({where:{id:domain.id},data:missing});}
        for(const file of source.files??[]){
          const previous=await tx.profileFile.findUnique({where:{id:file.id}});
          if(previous&&previous.profileId!==domain.id)throw Error("Public profile file ownership conflict");
          if(!previous)await tx.profileFile.create({data:{...file,profileId:domain.id}});
        }
        const model=tx[detailModel[user.role]];
        const previous=await model.findUnique({where:{profileId:domain.id}});
        if(!previous)await model.create({data:{profileId:domain.id,...remapReferences(source.detail,references)}});
        else {
          const fields=fillMissing(previous,remapReferences(source.detail,references));
          if(Object.keys(fields).length)await model.update({where:{profileId:domain.id},data:fields});
        }
        await tx.profileChoice.createMany({data:source.choices.map(c=>({profileId:domain.id,field:c.field,masterId:references.get(c.masterId)})),skipDuplicates:true});
        for(const item of source.items) {
          if(collisions.some(i=>i.id===item.id)){out.existingListings.push(item.id);continue;}
          const data=remapReferences(item.data,references);
          const row=await tx.workspaceItem.create({data:{...item,tenantId,ownerId:user.id,data,pricePerSqft:item.collection==="PROPERTIES"?propertyPricePerSqft(data):item.pricePerSqft}});
          if(item.collection==="PROPERTIES")await syncProperty(tx,row,true);
          if(item.collection==="MATERIAL_PRODUCTS")await syncMaterialProduct(tx,row,true);
          if(item.collection==="BUILDER_PROJECTS"){
            const native=source.projects?.find(project=>project.id===item.id);
            if(native){
              const {media,...project}=remapReferences(native,references);
              await tx.builderProject.create({data:{...project,tenantId,builderProfileId:domain.id}});
              if(media.length)await tx.projectMedia.createMany({data:media.map(file=>({...file,projectId:item.id}))});
            }else await importProject(tx,row);
          }
          out.createdListings.push(item.id);
        }
        for(const service of source.services??[]) {
          if(await tx.professionalService.findUnique({where:{id:service.id}}))continue;
          await tx.professionalService.create({data:{...remapReferences(service,references),tenantId,profileId:domain.id}});
        }
        return out;
      },{timeout:60000});
      for(const key of Object.keys(changes))report[key].push(...changes[key]);
    }catch(error){report.errors.push({id:source.user.id,reason:error.message});}
  }
  report.businesses=await importMarketBusinesses({batch:bundle.businesses,apply:true,tenantId});
  report.errors.push(...report.businesses.errors);
  return report;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  try{
    const fileIndex=process.argv.indexOf("--file");
    const path=fileIndex>=0?resolve(process.argv[fileIndex+1]??""):fileURLToPath(new URL("../data/marketplace-seed.json.gz",import.meta.url));
    const raw=await readFile(path);
    if(fileIndex<0||path.endsWith("current-catalogue.json.gz")){
      const manifest=JSON.parse(await readFile(fileIndex<0?new URL("../data/marketplace-seed.manifest.json",import.meta.url):path.replace(/\.json\.gz$/,".manifest.json"),"utf8"));
      if(createHash("sha256").update(raw).digest("hex")!==manifest.sha256)throw Error("Seed checksum mismatch. Pull both bundle and manifest.");
    }
    const bundle=JSON.parse((path.endsWith(".gz")?gunzipSync(raw,{maxOutputLength:64*1024*1024}):raw).toString("utf8"));
    const report=await seedMarketplace(bundle,{apply:process.argv.includes("--apply")});
    const dir=fileURLToPath(new URL("../../tmp/seed-reports/",import.meta.url));
    await mkdir(dir,{recursive:true});
    const reportPath=resolve(dir,"marketplace-"+new Date().toISOString().replace(/[:.]/g,"-")+".json");
    await writeFile(reportPath,JSON.stringify(report,null,2)+"\n",{mode:0o600});
    console.log(JSON.stringify({...Object.fromEntries(Object.entries(report).filter(([k])=>k!=="businesses").map(([k,v])=>[k,Array.isArray(v)?v.length:v])),
      businesses:report.businesses?Object.fromEntries(Object.entries(report.businesses).map(([k,v])=>[k,Array.isArray(v)?v.length:v])):undefined,reportPath}));
    if(report.errors.length)process.exitCode=1;
  }finally{await prisma.$disconnect();}
}

