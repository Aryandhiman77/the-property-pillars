/** Insert published source properties, including unclaimed publishers without login contacts. */
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {gzipSync,gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve,dirname} from "node:path";
import {z} from "zod";
import {prisma} from "../src/database/prisma.ts";
import {env} from "../src/config/env.ts";
import {syncProperty} from "../src/properties/domain.ts";
import {propertyPricePerSqft} from "../src/workspace/search-filters.ts";

const ownerSchema=z.object({
 id:z.string().regex(/^seed-account-[a-zA-Z0-9_-]+$/).max(180),
 fullName:z.string().trim().min(1).max(240),
 role:z.enum(["OWNER","DEALER","BUILDER"]),
 aboutMe:z.string().nullable().optional(),
 profileLocation:z.string().nullable().optional(),
 profileLogoUrl:z.string().nullable().optional(),
}).strict();
const itemSchema=z.object({
 id:z.string().regex(/^99acres-[0-9]+$/),
 ownerId:z.string(),
 title:z.string().trim().min(1).max(300),
 description:z.string().nullable(),
 status:z.literal("PUBLISHED"),
 publicAt:z.string().datetime(),
 data:z.record(z.unknown()),
}).strict();
const schema=z.object({
 version:z.literal(1),kind:z.literal("PUBLIC_SOURCE_PROPERTIES"),
 exportedAt:z.string().datetime(),owners:z.array(ownerSchema),items:z.array(itemSchema).max(10000),
}).strict();
const sha256=bytes=>createHash("sha256").update(bytes).digest("hex");
const defaultFile=fileURLToPath(new URL("../data/public-properties-sync.json.gz",import.meta.url));
export function validatePublicProperties(input){
 const bundle=schema.parse(input),owners=new Set(),items=new Set();
 for(const owner of bundle.owners){
  if(owners.has(owner.id))throw Error("Duplicate source publisher");
  owners.add(owner.id);
 }
 for(const item of bundle.items){
  if(items.has(item.id)||!owners.has(item.ownerId))throw Error("Duplicate property or missing publisher");
  items.add(item.id);
  let source;
  try{source=new URL(item.data.sourceUrl);}catch{throw Error("Property needs a public source URL");}
  if(source.protocol!=="https:"||source.username||source.password||!["99acres.com","www.99acres.com"].includes(source.hostname))
   throw Error("Property source is not the approved public catalogue");
 }
 return bundle;
}

export async function planPublicProperties(bundle,{db=prisma,tenantId=env.PUBLIC_TENANT_ID}={}){
 validatePublicProperties(bundle);
 const tenant=await db.tenant.findUnique({where:{id:tenantId},select:{id:true,isDemo:true}});
 if(!tenant||tenant.isDemo)throw Error("Choose an existing public tenant");
 const [owners,items]=await Promise.all([
  db.user.findMany({where:{id:{in:bundle.owners.map(owner=>owner.id)}},select:{id:true,tenantId:true,role:true,status:true,
   domainProfiles:{select:{role:true,verification:true}},ownedItems:{where:{collection:"DEALER_PROFILES",status:{in:["REJECTED","SUSPENDED","ARCHIVED"]}},select:{id:true}}}}),
  db.workspaceItem.findMany({where:{id:{in:bundle.items.map(item=>item.id)}},select:{id:true,tenantId:true,ownerId:true,collection:true,status:true}}),
 ]);
 const knownOwners=new Map(owners.map(owner=>[owner.id,owner])),knownItems=new Map(items.map(item=>[item.id,item])),sourceOwners=new Map(bundle.owners.map(owner=>[owner.id,owner]));
 const conflicts=[],missing=[],preservedOwnership=[];
 for(const item of bundle.items){
  const existing=knownItems.get(item.id),owner=knownOwners.get(item.ownerId),source=sourceOwners.get(item.ownerId);
  if(existing){
   if(existing.tenantId!==tenantId||existing.collection!=="PROPERTIES")conflicts.push({id:item.id,reason:"Existing listing belongs to another tenant or collection"});
   else if(existing.ownerId!==item.ownerId)preservedOwnership.push(item.id);
   continue; // Never overwrite or republish an existing record, including archived listings.
  }
  if(owner&&(owner.tenantId!==tenantId||owner.role!==source.role||owner.status!=="ACTIVE"||
   owner.domainProfiles.some(profile=>profile.role===source.role&&["SUSPENDED","REJECTED"].includes(profile.verification))||owner.ownedItems.length)){
   conflicts.push({id:item.id,reason:"Publisher is incompatible, inactive or moderated"});continue;
  }
  missing.push(item);
 }
 const newOwnerIds=[...new Set(missing.map(item=>item.ownerId))].filter(id=>!knownOwners.has(id));
 return {total:bundle.items.length,existing:items.length,newListings:missing.length,newPublishers:newOwnerIds.length,preservedOwnership:preservedOwnership.length,conflicts,missing,newOwnerIds};
}

export async function importPublicProperties(bundle,{db=prisma,tenantId=env.PUBLIC_TENANT_ID,apply=false}={}){
 const plan=await planPublicProperties(bundle,{db,tenantId});
 const summary={total:plan.total,existing:plan.existing,newListings:plan.newListings,newPublishers:plan.newPublishers,preservedOwnership:plan.preservedOwnership,conflicts:plan.conflicts,applied:false};
 if(plan.conflicts.length)throw Error("Import has ownership or moderation conflicts: "+JSON.stringify(plan.conflicts));
 if(!apply||!plan.missing.length)return summary;
 const imported=await db.$transaction(async tx=>{
  const current=await planPublicProperties(bundle,{db:tx,tenantId});
  if(current.conflicts.length||JSON.stringify(current.missing.map(item=>item.id))!==JSON.stringify(plan.missing.map(item=>item.id)))
   throw Error("Destination changed after preview; rerun the import");
  for(const owner of bundle.owners.filter(owner=>current.newOwnerIds.includes(owner.id))){
   // No email, phone, password, verification state, session or account access is copied.
   await tx.user.create({data:{...owner,tenantId,status:"ACTIVE"}});
  }
  for(const item of current.missing){
   const {publicAt,...fields}=item;
   const row=await tx.workspaceItem.create({data:{...fields,tenantId,collection:"PROPERTIES",publicAt:new Date(publicAt),pricePerSqft:propertyPricePerSqft(item.data)}});
   await syncProperty(tx,row,true);
  }
  return current.missing.map(item=>item.id);
 },{isolationLevel:"Serializable",maxWait:30000,timeout:180000});
 return {...summary,applied:true,imported:imported.length};
}

async function exportProperties(file){
 const records=await prisma.workspaceItem.findMany({where:{tenantId:env.PUBLIC_TENANT_ID,collection:"PROPERTIES",id:{startsWith:"99acres-"},status:"PUBLISHED",publicAt:{not:null},
  owner:{is:{id:{startsWith:"seed-account-"},status:"ACTIVE",role:{in:["OWNER","DEALER","BUILDER"]}}}},
  orderBy:{id:"asc"},select:{id:true,ownerId:true,title:true,description:true,status:true,publicAt:true,data:true,
   owner:{select:{id:true,fullName:true,role:true,aboutMe:true,profileLocation:true,profileLogoUrl:true}}}});
 const owners=[...new Map(records.map(({owner})=>[owner.id,owner])).values()];
 const items=records.map(({owner,...item})=>({...item,publicAt:item.publicAt.toISOString()}));
 const bundle=validatePublicProperties({version:1,kind:"PUBLIC_SOURCE_PROPERTIES",exportedAt:new Date().toISOString(),owners,items});
 const bytes=gzipSync(Buffer.from(JSON.stringify(bundle)),{level:9});
 const byCity=items.reduce((counts,item)=>(counts[item.data.city]=(counts[item.data.city]??0)+1,counts),{});
 const localMedia=[...new Set([...items.flatMap(item=>Array.isArray(item.data.mediaUrls)?item.data.mediaUrls:[]),...owners.map(owner=>owner.profileLogoUrl)].filter(url=>typeof url==="string"&&(url.startsWith("/")||/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(url))))];
 const manifest={version:1,sha256:sha256(bytes),properties:items.length,publishers:owners.length,byCity,localMedia};
 await mkdir(dirname(file),{recursive:true});
 await writeFile(file,bytes,{mode:0o600});
 await writeFile(file.replace(/\.json\.gz$/,".manifest.json"),JSON.stringify(manifest,null,2)+"\n");
 console.log(JSON.stringify(manifest));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const index=process.argv.indexOf("--file"),file=index<0?defaultFile:resolve(process.argv[index+1]);
  if(process.argv.includes("--export"))await exportProperties(file);
  else{
   const bytes=await readFile(file),manifest=JSON.parse(await readFile(file.replace(/\.json\.gz$/,".manifest.json"),"utf8"));
   if(sha256(bytes)!==manifest.sha256)throw Error("Property bundle checksum mismatch");
   const bundle=validatePublicProperties(JSON.parse(gunzipSync(bytes,{maxOutputLength:64*1024*1024})));
   console.log(JSON.stringify(await importPublicProperties(bundle,{apply:process.argv.includes("--apply")})));
  }
 }finally{await prisma.$disconnect();}
}
