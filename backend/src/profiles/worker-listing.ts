import {Prisma} from '@prisma/client';
import {createHash} from 'node:crypto';
import {nearestDeliveryCity} from '../locations/delivery-cities.js';
import {publicWorkerArea} from '../skilled-services/discovery.js';

export const workerListingInclude={workerProfile:true,user:true,choices:{include:{master:true}},files:{where:{field:'portfolio',visibility:'PUBLIC'},orderBy:{id:'asc'}}} satisfies Prisma.DomainProfileInclude;
type WorkerSource=Prisma.DomainProfileGetPayload<{include:typeof workerListingInclude}>;
export function workerListingContent(profile:WorkerSource){
 const worker=profile.workerProfile;
 const fields={fullName:profile.user.fullName,aboutMe:profile.user.aboutMe??'',workerAddress:worker?.workerAddress??'',trade:profile.choices.find(choice=>choice.field==='trade')?.master.name??'',locality:worker?.localityText??'',skillLevel:worker?.skillLevel??'',...(profile.choices.some(choice=>choice.field==='additionalTrades')?{additionalSkills:profile.choices.filter(choice=>choice.field==='additionalTrades').map(choice=>choice.master.name).sort()}: {})};
 const attachments=[...(profile.user.profileLogoUrl?[{field:'logoUrl',url:profile.user.profileLogoUrl}]:[]),...profile.files.map(file=>({field:'portfolio',url:'/api/v1/profiles/files/'+file.id}))];
 return {fields,attachments,hash:createHash('sha256').update(JSON.stringify({fields,attachments})).digest('hex')};
}

/** Publication approval is independent of identity verification. */
export async function syncWorkerListing(tx:Prisma.TransactionClient,profileId:string){
 const profile=await tx.domainProfile.findUnique({where:{id:profileId},include:workerListingInclude});
 if(!profile||profile.role!=='BLUE_COLLAR_WORKER'||!profile.workerProfile)return;
 const worker=profile.workerProfile,user=profile.user;
 const existing=await tx.workspaceItem.findFirst({where:{tenantId:user.tenantId,ownerId:user.id,collection:'WORKER_PROFILES'},orderBy:{createdAt:'asc'}});
 if(profile.verification==='SUSPENDED'){
  if(existing&&['AVAILABLE','BUSY'].includes(existing.status))await tx.workspaceItem.update({where:{id:existing.id},data:{status:'SUSPENDED',publicAt:null}});
  return;
 }
 if(existing&&['ARCHIVED','SUSPENDED','REJECTED'].includes(existing.status))return;
 const choice=(field:string)=>profile.choices.find(row=>row.field===field)?.master;
 const sharedAddress=await tx.userAddress.findFirst({where:{userId:user.id,tenantId:user.tenantId},orderBy:[{isDefault:'desc'},{createdAt:'asc'}],select:{postalCode:true,city:true,state:true,county:true,countryCode:true,pinConfirmed:true}});
 const trade=choice('trade'),city=choice('city'),state=choice('state'),country=choice('country');
 const complete=Boolean(sharedAddress?.postalCode&&sharedAddress.pinConfirmed&&trade&&worker.rate!=null&&worker.currency&&user.fullName&&user.phone&&profile.googleMapsUrl&&worker.workerAddress?.trim()&&worker.latitude!=null&&worker.longitude!=null);
 const approved=complete&&Boolean(worker.listingContentHash&&worker.listingContentHash===workerListingContent(profile).hash);
 if(!approved){
  if(existing&&['AVAILABLE','BUSY'].includes(existing.status))await tx.workspaceItem.update({where:{id:existing.id},data:{status:'DRAFT',publicAt:null}});
  return;
 }
 if(!trade||worker.latitude==null||worker.longitude==null)return;
 const nearby=nearestDeliveryCity(worker.latitude,worker.longitude);
 const busy=worker.availabilityPreference==='Busy'||Boolean(await tx.skilledWorkerService.count({where:{tenantId:user.tenantId,workerId:user.id,status:{in:['ACCEPTED','EN_ROUTE','ARRIVED']}}}));
 const status=busy?'BUSY':'AVAILABLE';
 const area=publicWorkerArea(sharedAddress?.city||nearby?.name||city?.name,sharedAddress?.countryCode||nearby?.countryCode||country?.code,sharedAddress?.state||nearby?.region||state?.name);
 const data:Prisma.JsonObject={...(existing?.data as Prisma.JsonObject??{}),trade:trade.name,tradeId:trade.id,additionalTradeIds:profile.choices.filter(choice=>choice.field==='additionalTrades').map(choice=>choice.masterId),city:sharedAddress?.city||nearby?.name||city?.name||'',county:sharedAddress?.county||'',state:sharedAddress?.state||nearby?.region||state?.name||'',countryCode:sharedAddress?.countryCode||nearby?.countryCode||country?.code||'',
  locality:worker.localityText??'',publicLatitude:area?.latitude??null,publicLongitude:area?.longitude??null,dailyRate:worker.rate,currency:worker.currency,rateType:worker.rateType??'',availableNow:status==='AVAILABLE',
  availableFrom:null,yearsExperience:worker.yearsExperience,skillLevel:worker.skillLevel,
  serviceAreas:worker.localityText?.split(',').map(value=>value.trim()).filter(Boolean)??[],
  profileId:profile.id,profileLogoUrl:user.profileLogoUrl,publicContactConsent:(existing?.data as Prisma.JsonObject|undefined)?.publicContactConsent!==false};
 for(const key of ['workerAddress','latitude','longitude','googleMapsUrl','mapUrl'])delete data[key];
 const content={title:user.fullName,description:user.aboutMe,data,status,publicAt:existing?.publicAt??new Date()};
 if(existing){
  if(existing.title===content.title&&existing.description===content.description&&existing.status===content.status&&JSON.stringify(existing.data)===JSON.stringify(data)&&existing.publicAt?.valueOf()===content.publicAt?.valueOf())return;
  await tx.workspaceItem.update({where:{id:existing.id},data:content});
 }
 else await tx.workspaceItem.create({data:{id:'worker-profile-'+profile.id,tenantId:user.tenantId,ownerId:user.id,collection:'WORKER_PROFILES',...content}});
}

/** Only portfolio files included in the current content approval may be public. */
export async function workerPublicPortfolio(tx:Prisma.TransactionClient,tenantId:string,userId:string){
 const profile=await tx.domainProfile.findFirst({where:{userId,role:'BLUE_COLLAR_WORKER',verification:{not:'SUSPENDED'},user:{tenantId,role:'BLUE_COLLAR_WORKER',status:'ACTIVE'}},include:workerListingInclude});
 if(!profile?.workerProfile?.listingContentHash||profile.workerProfile.listingContentHash!==workerListingContent(profile).hash)return [];
 if(!await tx.workspaceItem.count({where:{tenantId,ownerId:userId,collection:'WORKER_PROFILES',status:{in:['AVAILABLE','BUSY']},publicAt:{not:null}}}))return [];
 return profile.files.map(file=>({id:file.id,url:'/api/v1/profiles/files/'+file.id,title:'Work portfolio'}));
}
