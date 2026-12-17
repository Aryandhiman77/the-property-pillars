import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import {app} from '../src/app.js';
import {prisma} from '../src/database/prisma.js';
import {env} from '../src/config/env.js';
import {sessionService} from '../src/services/session.service.js';
import {uploadDirectory} from '../src/uploads/images.js';
import {serviceAdvertiserProfile} from '../src/workspace/service-advertiser-profile.js';

test('worker listing checks saved text/photo with Gemini and publishes without admin or payment',{skip:process.env.RUN_WORKER_LISTING_CHECK!=='1'},async t=>{
 const database=new URL(env.DATABASE_URL);assert(['localhost','127.0.0.1'].includes(database.hostname));assert.equal(database.port,'55433');
 const previous={key:env.GEMINI_API_KEY,tenant:env.PUBLIC_TENANT_ID};
 const tenant=await prisma.tenant.create({data:{name:'Worker direct-listing isolated test'}});
 const image=join(uploadDirectory,randomBytes(32).toString('hex')+'.webp');
 t.after(async()=>{
  env.GEMINI_API_KEY=previous.key;env.PUBLIC_TENANT_ID=previous.tenant;
  await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
  await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
  await prisma.tenant.delete({where:{id:tenant.id}});await unlink(image).catch(()=>{});await prisma.$disconnect();
 });
 env.GEMINI_API_KEY='isolated-test-key';env.PUBLIC_TENANT_ID=tenant.id;
 await mkdir(uploadDirectory,{recursive:true});await sharp({create:{width:8,height:8,channels:3,background:'#aacccc'}}).webp().toFile(image);
 const logoUrl='/api/v1/uploads/'+image.split(/[\\/]/).at(-1);
 const user=await prisma.user.create({data:{tenantId:tenant.id,role:'BLUE_COLLAR_WORKER',fullName:'Fixture worker '+randomUUID(),phone:'+19995550910',phoneVerifiedAt:new Date(),aboutMe:'Electrical work and household repairs.',profileLogoUrl:logoUrl,passwordHash:'isolated-test'}});
 const cookie=env.SESSION_COOKIE_NAME+'='+(await sessionService.issue({tenantId:tenant.id,userId:user.id,role:user.role,passwordHash:user.passwordHash!})).token;
 let profile=(await request(app).get('/api/v1/profiles/me').set('Cookie',cookie).expect(200)).body.data;
 let mode='approve',serial=0;const calls:{review:string;fields:Record<string,string>}[]=[];
 t.mock.method(globalThis,'fetch',async(input:unknown,init?:RequestInit)=>{
  assert(String(input).startsWith('https://generativelanguage.googleapis.com/'),'no billing or unrelated provider calls');
  const body=JSON.parse(String(init?.body)),payload=JSON.parse(body.contents[0].parts[0].text);calls.push(payload);
  assert.match(body.systemInstruction.parts[0].text,/only for adult sexual content/i);
  if(mode==='outage')return new Response(null,{status:429});
  if(mode==='malformed')return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'{}'}]}}]});
  assert.equal(payload.review,'PROFILE');assert(body.contents[0].parts.some((part:{inlineData?:unknown})=>part.inlineData));
  if(mode==='account-race')await prisma.user.update({where:{id:user.id},data:{aboutMe:'Concurrent saved account change '+randomUUID()}});
  if(mode==='revision-race')await prisma.domainProfile.update({where:{id:profile.id},data:{revision:{increment:1}}});
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({adult:mode.startsWith('adult'),issues:[],documents:[],rera:{status:'NOT_PROVIDED',message:'No RERA supplied'}})}]}}]});
 });
 const list=()=>request(app).post('/api/v1/profiles/me/list').set('Cookie',cookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision});
 const refresh=async()=>{profile=(await request(app).get('/api/v1/profiles/me').set('Cookie',cookie).expect(200)).body.data;};
 const freshCase=async(next:string)=>{mode=next;await prisma.user.update({where:{id:user.id},data:{fullName:'Worker content test '+(++serial)+' '+randomUUID()}});await refresh();};
 const publicCount=()=>prisma.workspaceItem.count({where:{tenantId:tenant.id,collection:'WORKER_PROFILES',publicAt:{not:null},status:{in:['AVAILABLE','BUSY']}}});
 await t.test('incomplete profiles and other roles cannot publish',async()=>{
  await list().expect(422);assert.equal(calls.length,0);
  const buyer=await prisma.user.create({data:{tenantId:tenant.id,role:'BUYER',fullName:'Other role',passwordHash:'isolated-test'}});
  const otherCookie=env.SESSION_COOKIE_NAME+'='+(await sessionService.issue({tenantId:tenant.id,userId:buyer.id,role:buyer.role,passwordHash:buyer.passwordHash!})).token;
  await request(app).post('/api/v1/profiles/me/list').set('Cookie',otherCookie).set('Origin',env.allowedOrigins[0]).send({revision:0}).expect(403);
 });
 await prisma.userAddress.create({data:{tenantId:tenant.id,userId:user.id,name:user.fullName,mobile:user.phone!,addressLine1:'12, Example Street',landmark:'Fixture landmark',city:'Ambala',state:'Haryana',countryCode:'IN',postalCode:'133001',latitude:30.33653203672225,longitude:76.86662660897655,pinConfirmed:true,isDefault:true}});
 await refresh();
 const trade=await prisma.masterItem.create({data:{id:'worker-test-'+randomUUID(),tenantId:tenant.id,kind:'TRADE',code:'FIXTURE-TRADE',name:'Fixture Electrician',active:true}});
 profile=(await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',cookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section:'Account',values:{trade:trade.id,rate:900,currency:'INR'}}).expect(200)).body.data;
 assert.equal(profile.completion.percentage,100);
 await t.test('a pending mobile number cannot create an incomplete public record',async()=>{
  await prisma.user.update({where:{id:user.id},data:{phone:null,pendingRegistrationPhone:user.phone}});await refresh();
  const before=calls.length;const response=await list().expect(422);assert.equal(response.body.error.code,'VERIFY_MOBILE_BEFORE_LISTING');assert.equal(calls.length,before);
  await prisma.user.update({where:{id:user.id},data:{phone:user.phone,pendingRegistrationPhone:null}});await refresh();
 });
 for(const [scenario,status] of [['adult-text',422],['adult-image',422],['outage',503],['malformed',503],['account-race',409],['revision-race',409]] as const){
  await t.test(scenario+' leaves the profile private',async()=>{await freshCase(scenario);await list().expect(status);assert.equal(await publicCount(),0);});
 }
 await t.test('clean text and photo publish for free without marking identity verified',async()=>{
  await freshCase('approve');profile=(await list().expect(200)).body.data;
  assert.equal(profile.listing.listed,true);assert.equal(profile.listing.status,'AVAILABLE');assert.equal(profile.verification,'NOT_SUBMITTED');assert.equal(await publicCount(),1);
  assert(!('listingContentHash' in profile.values));assert(calls.some(call=>call.review==='PROFILE'));
  for(const call of calls)for(const key of ['email','phone','latitude','longitude','googleMapsUrl'])assert(!(key in call.fields));
  const publicProfile=await serviceAdvertiserProfile(tenant.id,user.id);assert(publicProfile);assert.equal(publicProfile.verified,false);assert.equal(publicProfile.contact.phone,true);
  const search=(await request(app).get('/api/v1/public/workers/search').expect(200)).body.data;assert.equal(search.total,1);assert(search.items[0].data.businessProfile.workerAvailability);assert.equal(search.items[0].data.businessProfile.verified,false);
  const before=calls.length;await list().expect(200);assert.equal(calls.length,before);assert.equal(await prisma.workspaceEvent.count({where:{tenantId:tenant.id,action:'WORKER_PROFILE_LISTED'}}),1);
 });
 await t.test('public content edits unlist until checked again',async()=>{
  profile=(await request(app).patch('/api/v1/profiles/me/BLUE_COLLAR_WORKER').set('Cookie',cookie).set('Origin',env.allowedOrigins[0]).send({revision:profile.revision,section:'Account',values:{rate:1000}}).expect(200)).body.data;
  await prisma.user.update({where:{id:user.id},data:{aboutMe:'Updated household service work.'}});await refresh();assert.equal(profile.listing.listed,false);assert.equal(await publicCount(),0);profile=(await list().expect(200)).body.data;assert.equal(profile.listing.listed,true);
 });
 await t.test('suspension and archive cannot be bypassed by listing',async()=>{
  await prisma.domainProfile.update({where:{id:profile.id},data:{verification:'SUSPENDED'}});await refresh();const before=calls.length;await list().expect(409);assert.equal(calls.length,before);
  await prisma.domainProfile.update({where:{id:profile.id},data:{verification:'NOT_SUBMITTED'}});
  await prisma.workspaceItem.updateMany({where:{tenantId:tenant.id,collection:'WORKER_PROFILES'},data:{status:'ARCHIVED',publicAt:null}});await refresh();await list().expect(409);assert.equal(await publicCount(),0);
 });
});
