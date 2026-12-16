/** Import only Google-sourced vendors with evidenced, branded product offerings.
 * Dry run: node --import tsx backend/scripts/import-sourced-material-vendors.mjs
 * Apply: same command with --apply. Source and reports remain in ignored seed-data.
 * Never changes existing users' credentials, verification, or listings.
 */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parsePhoneNumberFromString} from 'libphonenumber-js/max';
import {prisma as db} from '../src/database/prisma.ts';
import {env} from '../src/config/env.ts';
import {hashPassword,verifyPassword} from '../src/utils/password.ts';
import {ensureCatalog,masterSeed,masterCode} from '../src/profiles/masters.ts';
import {findDeliveryCities,getDeliveryCityCentre} from '../src/locations/delivery-cities.ts';
import {syncMaterialProduct} from '../src/materials/product.ts';
import {materialCategories,materialUnits} from '@the-property-pillar/contracts';

const folder=new URL('../../seed-data/material-vendors-2026-12-08/',import.meta.url);
const id=(prefix,value)=>prefix+createHash('sha256').update(value).digest('hex').slice(0,24);
const clean=value=>Object.fromEntries(Object.entries(value).filter(([,v])=>v!==null&&v!==undefined));
const contactPhone=(p)=>p.phones.map(value=>parsePhoneNumberFromString(value,p.discoveryCountry)).find(n=>n?.isValid()&&['MOBILE','FIXED_LINE_OR_MOBILE'].includes(n.getType()))?.number;
const safeEmail=(p)=>{
 const email=p.email?.value?.toLowerCase();
 // Brand-locator corporate support addresses are not the shop's login identity.
 if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||/support|care|info@.*(?:cement|paints|kajaria)|customercare|noreply|example\./i.test(email))return undefined;
 return email;
};
const offered=(p)=>p.offerings.filter(o=>o.brand&&o.title&&o.title.length<=160&&materialCategories.some(c=>c.value===o.category)&&o.evidence?.url&&o.evidence?.text&&/^(GOOGLE_BUSINESS_EXPLICIT_PRODUCT|STRUCTURED_PRODUCT|VENDOR_CATALOGUE_HEADING|OFFICIAL_BRAND_DEALER_OFFERING)$/.test(o.evidence.kind));
export async function importSourcedMaterialVendors(batch,{apply=false,tenantId=env.PUBLIC_TENANT_ID}={}){
 if(!['localhost','127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname))throw Error('This importer targets the authorised local website database only.');
 const candidates=batch.candidates||batch.selected;if(!Array.isArray(candidates)||!Array.isArray(batch.targets))throw Error('Missing verified source candidates.');
 const report={applied:apply,capturedAt:batch.capturedAt,createdAt:new Date().toISOString(),created:[],existing:[],skipped:[],errors:[],counts:{},shortfalls:[]};
 const seen=new Set();
 if(apply){await db.tenant.findUniqueOrThrow({where:{id:tenantId}});await ensureCatalog(tenantId);}
 const known=await db.user.findMany({select:{id:true,email:true,phone:true,role:true,tenantId:true}});
 const byContact=new Map(known.flatMap(u=>[u.email?.toLowerCase(),u.phone].filter(Boolean).map(c=>[c,u])));
 let prior;
 try{prior=JSON.parse(await readFile(new URL('import-report.json',folder),'utf8'));}catch{}
 const retained=[...new Map([...(prior?.created||[]),...(prior?.existing||[])].filter(p=>known.some(u=>u.id===p.id&&u.tenantId===tenantId&&u.role==='VENDOR')).map(p=>[p.id,p])).values()];
 const credited=new Set(retained.map(p=>p.id));
 report.existing.push(...retained);
 async function importCity(target){
  let count=retained.filter(p=>p.city===target.city).length;
  const cityCandidates=candidates.filter(p=>p.discoveryCity===target.city).sort((a,b)=>b.websiteSources.length-a.websiteSources.length||b.offerings.length-a.offerings.length);
  for(const p of cityCandidates){
   if(count>=target.target)break;
   if(!p.placeId?.startsWith('ChIJ')||!p.sourceUrl?.startsWith('https://www.google.com/maps/')||!p.address||!p.name){report.skipped.push({name:p.name,city:target.city,reason:'Missing Google business identity/address'});continue;}
   const products=offered(p),phone=contactPhone(p),publishedEmail=safeEmail(p),identifier=phone||publishedEmail;
   if(!products.length||!identifier){report.skipped.push({name:p.name,city:target.city,reason:!products.length?'No evidenced branded products':'No valid mobile or business email'});continue;}
   const ownerId=id('seed-material-vendor-',p.placeId);
   if(seen.has(identifier))continue;
   const current=byContact.get(identifier),emailOwner=publishedEmail&&byContact.get(publishedEmail);
   if(current&&current.id!==ownerId){report.skipped.push({name:p.name,city:target.city,reason:'Contact already belongs to an existing account'});continue;}
   // A shop's mobile can register it even if its corporate contact email is shared.
   const email=emailOwner&&emailOwner.id!==ownerId?undefined:publishedEmail;
   seen.add(identifier);
   if(current){if(!credited.has(ownerId)){report.existing.push({id:ownerId,name:p.name,city:target.city});credited.add(ownerId);count++;}continue;}
   if(email)byContact.set(email,{id:ownerId});
   try{
    const passwordHash=apply?await hashPassword(identifier):undefined;
    if(apply&&!await verifyPassword(identifier,passwordHash))throw Error('Credential hashing check failed');
    const country=p.discoveryCountry,cityName=target.city.replace(/ Bihar$/,''),stateName=target.state;
    const matching=findDeliveryCities(cityName,country,stateName),city=matching.length===1?matching[0]:undefined;
    const countryMaster=masterSeed(tenantId,'COUNTRY',country,country==='IN'?'India':'United States');
    const stateMaster=masterSeed(tenantId,'STATE',country+'-'+masterCode(city?.region||stateName),city?.region||stateName,countryMaster.id);
    const cityMaster={...masterSeed(tenantId,'CITY',city?.id||country+'-'+masterCode(cityName),city?.name||cityName,stateMaster.id),...(city?getDeliveryCityCentre(city.id):{})};
    const postalCode=p.address.match(country==='IN'?/\b[1-9]\d{5}\b/:/\b\d{5}(?:-\d{4})?\b/)?.[0];
    const about=p.name+' supplies '+[...new Set(products.map(o=>o.title))].join(', ')+'.';
    const profileId=id('sourced-material-profile-',p.placeId);
    const listings=products.map(o=>{
     const data=clean({...o.data,brand:o.brand,category:o.category,pricingType:o.data?.pricingType||'ON_REQUEST',currency:o.data?.currency||(country==='IN'?'INR':'USD'),
      city:city?.name||cityName,state:city?.region||stateName,locality:p.locality,countryCode:country,photoEnquiryPhone:phone,
      sourceBusiness:{source:'GOOGLE_MAPS',sourceIdentity:p.placeId,sourceUrl:p.sourceUrl,capturedAt:p.capturedAt,website:p.website,contacts:clean({email:publishedEmail,phone,whatsapp:p.whatsapp?.value}),office:{address:p.address,latitude:p.coordinates?.[0],longitude:p.coordinates?.[1],imageUrls:p.photos},missingFields:['ownership verification',...email?[]:['email'],...p.whatsapp?[]:['WhatsApp'],'current stock',...p.delivery?[]:['delivery terms']]},
      sourceListing:o.evidence});
     // Retain only real photos from product structured data; no stock substitutes.
     data.mediaUrls=(Array.isArray(data.mediaUrls)?data.mediaUrls:[]).filter(url=>typeof url==='string'&&/^https?:\/\//.test(url));
     const unit=materialUnits.find(u=>o.data?.unit===u.value);if(unit)data.unit=unit.value;
     return {id:id('sourced-material-product-',p.placeId+'|'+o.title.toLowerCase()),title:o.title,description:o.title+' supplied by '+p.name+'.',data};
    });
    if(apply)await db.$transaction(async tx=>{
     await tx.user.create({data:clean({id:ownerId,tenantId,role:'VENDOR',status:'ACTIVE',fullName:p.name,phone,email,passwordHash,aboutMe:about.slice(0,2000),profileLocation:cityMaster.name,profileLogoUrl:p.logo})});
     const [latitude,longitude]=p.coordinates||[];
     await tx.domainProfile.create({data:{id:profileId,userId:ownerId,role:'VENDOR',googleMapsUrl:p.sourceUrl,verification:'NOT_SUBMITTED',vendorProfile:{create:clean({businessName:p.name,about:about.slice(0,2000),website:p.website,whatsapp:p.whatsapp?.value,address:p.address,postalCode,localityText:p.locality,latitude,longitude,delivery:p.delivery?.value})}}});
     for(const master of [countryMaster,stateMaster,cityMaster])await tx.masterItem.upsert({where:{id:master.id},update:{},create:master});
     const choices=[{profileId,field:'country',masterId:countryMaster.id},{profileId,field:'state',masterId:stateMaster.id},{profileId,field:'city',masterId:cityMaster.id}];
     for(const [field,entries] of [['categories',[...new Set(products.map(o=>o.category))]],['brands',[...new Set(products.map(o=>o.brand))]]]){
      for(const value of entries){
       const kind=field==='brands'?'BRAND':'MATERIAL_CATEGORY';
       let master=await tx.masterItem.findFirst({where:{tenantId,kind,OR:[{code:value},{name:{equals:value,mode:'insensitive'}}]}});
       if(!master){const seed=masterSeed(tenantId,kind,masterCode(value),value);master=await tx.masterItem.upsert({where:{id:seed.id},update:{},create:seed});}
       choices.push({profileId,field,masterId:master.id});
      }
     }
     await tx.profileChoice.createMany({data:choices,skipDuplicates:true});
     for(const listing of listings){const row=await tx.workspaceItem.create({data:{...listing,tenantId,ownerId,collection:'MATERIAL_PRODUCTS',status:'PUBLISHED',publicAt:new Date(),searchPrice:listing.data.indicativePrice??null}});await syncMaterialProduct(tx,row,true);}
    },{timeout:30000});
    report.created.push({id:ownerId,name:p.name,city:target.city,login:identifier,passwordRule:'same as login',profileUrl:'/en/advertisers/'+ownerId,sourceUrl:p.sourceUrl,products:listings.map(l=>({id:l.id,title:l.title,source:l.data.sourceListing.url})),missing:clean({email:!email,postalCode:!postalCode,whatsapp:!p.whatsapp,deliveryTerms:true})});
    byContact.set(identifier,{id:ownerId});if(email)byContact.set(email,{id:ownerId});count++;
   }catch(e){report.errors.push({name:p.name,city:target.city,reason:e.message});}
  }
  report.counts[target.city]=count;
  if(count<target.target)report.shortfalls.push({city:target.city,target:target.target,found:count});
  console.log(JSON.stringify({city:target.city,eligible:count,target:target.target,applied:apply}));
 }
 let next=0;
 await Promise.all(Array.from({length:Math.min(4,batch.targets.length)},async()=>{while(next<batch.targets.length)await importCity(batch.targets[next++]);}));
 return report;
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/import-sourced-material-vendors.mjs')){
 try{
  const batch=JSON.parse(await readFile(new URL('verified-offerings.json',folder),'utf8'));
  const report=await importSourcedMaterialVendors(batch,{apply:process.argv.includes('--apply')});
  await writeFile(new URL(report.applied?'import-report.json':'import-preview.json',folder),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({applied:report.applied,created:report.created.length,existing:report.existing.length,products:report.created.reduce((s,p)=>s+p.products.length,0),skipped:report.skipped.length,errors:report.errors.length,shortfalls:report.shortfalls}));
  if(report.errors.length)process.exitCode=1;
 }finally{await db.$disconnect();}
}
