import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import request from 'supertest';
import {roleSections} from '@the-property-pillar/contracts';
import {env} from '../src/config/env.js';
import {prisma} from '../src/database/prisma.js';
import {app} from '../src/app.js';
import {sessionService} from '../src/services/session.service.js';
import {serviceAdvertiserProfile} from '../src/workspace/service-advertiser-profile.js';
import {syncWorkerListing} from '../src/profiles/worker-listing.js';
import {completion} from '../src/profiles/profile.js';

test('worker profile retains compact required Account and optional skills without changing completion',()=>{
 const sections=roleSections.BLUE_COLLAR_WORKER,account=sections.find(section=>section.title==='Account')!;
 assert.deepEqual(sections.map(section=>section.title),['Account','Skills and services']);
 assert(sections[1]!.fields.every(field=>!field.required));
 assert(account.fields.some(field=>field.key==='whatsapp'));assert(account.fields.some(field=>field.key==='googleMapsUrl'));
 assert(!account.fields.find(field=>field.key==='googleMapsUrl')?.required);
 assert(!account.fields.find(field=>field.key==='workerAddress')?.required);
 assert.equal(account.fields.find(field=>field.key==='trade')?.label,'Primary skill');
 assert(!sections.flatMap(section=>section.fields).some(field=>['cover','languages','channels','useMobileForWhatsapp','country','state','city','localities','localityText','preferredLanguage','availability','availableFrom'].includes(field.key)));
 const values={sharedAddressPostalCode:'133001',workerAddress:'12, Example Street, Ambala',googleMapsUrl:'https://www.google.com/maps?q=30.336533203672225,76.86662660897655',latitude:30.336533203672225,longitude:76.86662660897655,trade:'fixture-trade',rate:1200,currency:'INR'};
 const user={fullName:'Fixture Worker',phone:'+19995550123',email:'worker@example.invalid',emailVerifiedAt:new Date(),phoneVerifiedAt:new Date()};
 const full=completion('BLUE_COLLAR_WORKER',values,user,[],true);
 assert.equal(full.percentage,100);assert.deepEqual(full.completedSections,['Account']);
 const missingPin=completion('BLUE_COLLAR_WORKER',{...values,latitude:null,longitude:null},user,[],true);
 assert.equal(missingPin.percentage,86);assert.deepEqual(missingPin.incompleteSections[0]!.missing,['My addresses']);
 const missingAddress=completion('BLUE_COLLAR_WORKER',{...values,sharedAddressPostalCode:''},user);
 assert.equal(missingAddress.percentage,86);assert.deepEqual(missingAddress.incompleteSections[0]!.missing,['My addresses']);
});

test('one saved worker pin and work details complete and publish without removed sections',{skip:process.env.RUN_WORKER_PROFILE_CHECK!=='1'},async t=>{
 t.mock.method(globalThis,'fetch',async(input:unknown)=>{
  assert(String(input).startsWith('https://generativelanguage.googleapis.com/'),'only the profile-review provider is mocked');
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({adult:false,issues:[],documents:[],rera:{status:'NOT_PROVIDED',message:'No registration supplied'}})}]}}]});
 });
 assert(['127.0.0.1','localhost'].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:'Worker profile isolated verification'}}),previousTenant=env.PUBLIC_TENANT_ID,previousOtp=env.SERVICE_OTP_SECRET,previousGemini=env.GEMINI_API_KEY;
 try{
  env.PUBLIC_TENANT_ID=tenant.id;
  env.GEMINI_API_KEY='isolated-profile-review-test-key';
  env.SERVICE_OTP_SECRET=randomBytes(32).toString('hex');
  const user=await prisma.user.create({data:{tenantId:tenant.id,role:'BLUE_COLLAR_WORKER',fullName:'Fixture Electrician',email:randomUUID()+'@example.invalid',phone:'+19995550123',phoneVerifiedAt:new Date(),passwordHash:'fixture',aboutMe:'Fixture skilled worker services.'}}),admin=await prisma.user.create({data:{tenantId:tenant.id,role:'ADMIN',fullName:'Fixture worker reviewer',email:randomUUID()+'@example.invalid',passwordHash:'fixture'}});
  const cookie=async(u:typeof admin)=>env.SESSION_COOKIE_NAME+'='+(await sessionService.issue({userId:u.id,tenantId:tenant.id,role:u.role,passwordHash:'fixture'})).token;
  const workerCookie=await cookie(user),adminCookie=await cookie(admin);
  await prisma.user.update({where:{id:user.id},data:{emailVerifiedAt:new Date()}});
  const initialReads=await Promise.all(Array.from({length:4},()=>request(app).get('/api/v1/profiles/me').set('Cookie',workerCookie).expect(200)));
  assert.equal(new Set(initialReads.map(response=>response.body.data.id)).size,1,'parallel first profile reads share the same profile');
  let profile=initialReads[0]!.body.data;
  assert.equal(profile.values.travel,true,'new worker profiles default to the travel flow');
  await prisma.domainProfile.update({where:{id:profile.id},data:{useMobileForWhatsapp:true}});
  const first=(await request(app).get('/api/v1/profiles/masters?kind=TRADE').set('Cookie',workerCookie).expect(200)).body.data;assert.equal(first.items.length,50);assert(first.next);
  const trades=(await request(app).get('/api/v1/profiles/masters').query({kind:'TRADE',cursor:first.next}).set('Cookie',workerCookie).expect(200)).body.data.items;assert(trades.length>20);
  const trade=(await request(app).get('/api/v1/profiles/masters?kind=TRADE&q=Electrician').set('Cookie',workerCookie).expect(200)).body.data.items[0];assert(trade);
  const save=async(section:string,values:Record<string,unknown>)=>{const response=await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section,values});assert.equal(response.status,200,JSON.stringify(response.body));profile=response.body.data;};
  await request(app).post('/api/v1/account/addresses/from-location').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({latitude:30.336533203672225,longitude:76.86662660897655,accuracy:20,addressLine1:'12, Example Street',addressLine2:'',city:'Ambala',state:'Haryana',countryCode:'IN',postalCode:'133001'}).expect(201);
  profile=(await request(app).get('/api/v1/profiles/me').set('Cookie',workerCookie).expect(200)).body.data;
  await save('Account',{whatsapp:'+19995550456'});
  assert.equal(profile.values.whatsapp,'+19995550456');assert.equal(profile.account.phone,'+19995550123');assert(Math.abs(profile.values.latitude-30.336533203672225)<1e-12);assert(Math.abs(profile.values.longitude-76.86662660897655)<1e-12);
  await save('Account',{trade:trade.id,rate:1250,currency:'INR',rateType:'Hourly'});
  assert.equal(profile.completion.percentage,100);
  for(const section of ['Experience','Service area','Communication'])await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section,values:{travel:false}}).expect(422);
  await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section:'Account',values:{country:'unused',travel:false}}).expect(422);
  await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section:'Account',values:{availability:'Available Now',availableFrom:'2030-01-01'}}).expect(422);
  await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section:'Account',values:{googleMapsUrl:'https://www.google.com/maps/search/?api=1&query=Ambala'}}).expect(422);
  assert.equal((await request(app).get('/api/v1/public/workers/search').expect(200)).body.data.total,0);
  profile=(await request(app).post('/api/v1/profiles/me/list').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision}).expect(200)).body.data;
  assert.equal(profile.listing.listed,true);assert.equal(profile.verification,'NOT_SUBMITTED');
  let listings=(await request(app).get('/api/v1/public/workers/search').expect(200)).body.data;assert.equal(listings.total,1);assert.equal(listings.items[0].data.rateType,'Hourly');assert(listings.items[0].data.city);assert.equal(listings.items[0].data.advertiserId,user.id);assert.doesNotMatch(JSON.stringify(listings),/19995550|passwordHash/);
  const publicProfile=await serviceAdvertiserProfile(tenant.id,user.id);assert(publicProfile);assert.equal(publicProfile.cover,undefined);
  // A public city centre is optional when the catalogue has no matching centre.
  // Missing approximate geography must never expose the worker's saved pin.
  if(publicProfile.office?.coordinates)assert.notDeepEqual(publicProfile.office.coordinates,[30.336533203672225,76.86662660897655]);
  assert.doesNotMatch(JSON.stringify(publicProfile),/30\.336533203672225|76\.86662660897655/);assert.equal(publicProfile.worker?.rate,1250);assert.equal(publicProfile.worker?.travel,true);
  const buyer=await prisma.user.create({data:{tenantId:tenant.id,role:'BUYER',fullName:'Fixture work requester',phone:'+19995550999',phoneVerifiedAt:new Date(),passwordHash:'fixture'}});
  const buyerCookie=await cookie(buyer);
  await prisma.user.update({where:{id:buyer.id},data:{email:'buyer@example.invalid',emailVerifiedAt:new Date()}});
  // Existing pre-migration normal enquiries remain actionable. New enquiries must use the unified confirmed contact endpoint.
  const legacyEnquiry=async(title:string)=>({body:{data:await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:user.id,parentId:listings.items[0].id,collection:'SERVICE_INQUIRIES',title,status:'PENDING',data:{workerProfileId:listings.items[0].id,fullName:buyer.fullName,phone:buyer.phone,message:'Fixture electrical work requirement.',consentAccepted:true}}})}});
  const enquiry=await legacyEnquiry('Electrical work request');
  const stored=await prisma.workspaceItem.findUniqueOrThrow({where:{id:enquiry.body.data.id}});assert.equal(stored.targetUserId,user.id);assert.equal(stored.parentId,listings.items[0].id);assert.equal(stored.status,'PENDING');
  const secondEnquiry=await legacyEnquiry('Another electrical work request');
  const patchInquiry=(id:string)=>request(app).patch('/api/v1/workspace/serviceInquiries/'+id).set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({status:'ACCEPTED'});
  const acceptance=await patchInquiry(enquiry.body.data.id);assert.equal(acceptance.status,200,JSON.stringify(acceptance.body));
  const accepted=await prisma.skilledWorkerService.findUniqueOrThrow({where:{id:stored.id}});assert.equal(accepted.mode,'NORMAL');assert.equal(accepted.status,'ACCEPTED');
  await patchInquiry(secondEnquiry.body.data.id).expect(409);
  assert.equal((await serviceAdvertiserProfile(tenant.id,user.id))?.worker?.busy,true);
  const pending=(await request(app).get('/api/v1/skilled-worker-services/'+secondEnquiry.body.data.id).set('Cookie',workerCookie).expect(200)).body.data;
  assert.equal(pending.permissions.accept,false);
  profile=(await request(app).get('/api/v1/profiles/me').set('Cookie',workerCookie).expect(200)).body.data;
  await save('Account',{rate:1500});listings=(await request(app).get('/api/v1/public/workers/search').expect(200)).body.data;assert.equal(listings.items[0].status,'BUSY');assert.equal(listings.items[0].data.availableNow,false);assert.equal(listings.items[0].data.dailyRate,1500);assert.equal(listings.total,1);
  // Rate edits preserve content approval; listing retries must retain Busy.
  profile=(await request(app).post('/api/v1/profiles/me/submit').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision}).expect(200)).body.data;
  assert.equal(profile.values.availability,'Busy');
  await request(app).patch('/api/v1/workspace/serviceInquiries/'+stored.id).set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({status:'COMPLETED'}).expect(409);
  const otp=(await request(app).get('/api/v1/skilled-worker-services/'+stored.id+'/completion-otp').set('Cookie',buyerCookie).expect(200)).body.data.code;
  const action=(name:string,id=stored.id)=>request(app).post('/api/v1/skilled-worker-services/'+id+'/'+name).set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]);
  await action('complete').send({code:otp}).expect(409);
  assert.equal((await action('en-route').send({}).expect(200)).body.data.status,'EN_ROUTE');
  await action('complete').send({code:otp}).expect(409);
  assert.equal((await action('arrived').send({}).expect(200)).body.data.status,'ARRIVED');
  const wrong=otp==='000000'?'111111':'000000';
  await request(app).post('/api/v1/skilled-worker-services/'+stored.id+'/complete').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({code:wrong}).expect(422);
  await patchInquiry(secondEnquiry.body.data.id).expect(409);
  await request(app).post('/api/v1/skilled-worker-services/'+stored.id+'/complete').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({code:otp}).expect(200);
  assert.equal((await serviceAdvertiserProfile(tenant.id,user.id))?.worker?.busy,false);
  listings=(await request(app).get('/api/v1/public/workers/search').expect(200)).body.data;assert.equal(listings.items[0].status,'AVAILABLE');assert.equal(listings.items[0].data.availableNow,true);
  await patchInquiry(secondEnquiry.body.data.id).expect(200);
  const secondOtp=(await request(app).get('/api/v1/skilled-worker-services/'+secondEnquiry.body.data.id+'/completion-otp').set('Cookie',buyerCookie).expect(200)).body.data.code;
  await action('en-route',secondEnquiry.body.data.id).send({}).expect(200);
  await action('arrived',secondEnquiry.body.data.id).send({}).expect(200);
  await request(app).post('/api/v1/skilled-worker-services/'+secondEnquiry.body.data.id+'/complete').set('Cookie',workerCookie).set('Origin',env.allowedOrigins[0]).send({code:secondOtp}).expect(200);
  await prisma.workspaceItem.updateMany({where:{tenantId:tenant.id,collection:'WORKER_PROFILES'},data:{status:'ARCHIVED',publicAt:null}});await prisma.$transaction(tx=>syncWorkerListing(tx,profile.id));assert.equal((await request(app).get('/api/v1/public/workers/search').expect(200)).body.data.total,0);
 }finally{
  env.PUBLIC_TENANT_ID=previousTenant;env.SERVICE_OTP_SECRET=previousOtp;env.GEMINI_API_KEY=previousGemini;await prisma.skilledServiceDelivery.deleteMany({where:{service:{tenantId:tenant.id}}});await prisma.skilledServiceTracking.deleteMany({where:{service:{tenantId:tenant.id}}});await prisma.skilledWorkerService.deleteMany({where:{tenantId:tenant.id}});await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});await prisma.tenant.delete({where:{id:tenant.id}});
 }
});

