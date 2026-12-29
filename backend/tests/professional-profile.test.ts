import assert from 'node:assert/strict';
import {randomInt,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import request from 'supertest';
import {roleSections} from '@the-property-pillar/contracts';
import {app} from '../src/app.js';
import {prisma} from '../src/database/prisma.js';
import {env} from '../src/config/env.js';
import {sessionService} from '../src/services/session.service.js';
import {catalogRegionCities} from '../src/locations/delivery-cities.js';

test('professional fields keep WhatsApp/maps in Account and free-text service areas',()=>{
 const sections=roleSections.PROFESSIONAL,account=sections.find(s=>s.title==='Account')!;
 for(const key of ['whatsapp','useMobileForWhatsapp','googleMapsUrl'])assert(account.fields.some(f=>f.key===key));
 assert(!sections.flatMap(s=>s.fields).some(f=>f.key==='subcategory'));
 assert.equal(sections.find(s=>s.title==='Service area')!.fields.find(f=>f.key==='localityText')?.kind,'text');
 assert(catalogRegionCities('IN','Haryana').length>50);
});

test('professional category admin, complete city paging, WhatsApp and map persistence',{skip:process.env.RUN_PROFESSIONAL_PROFILE_CHECK!=='1'},async()=>{
 assert(['localhost','127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:'Professional profile isolated check'}});
 try{
  const phone='+919'+randomInt(0,1_000_000_000).toString().padStart(9,'0');
  const user=await prisma.user.create({data:{tenantId:tenant.id,role:'PROFESSIONAL',fullName:'Professional fixture',email:randomUUID()+'@example.invalid',phone,passwordHash:'fixture'}});
  const admin=await prisma.user.create({data:{tenantId:tenant.id,role:'ADMIN',fullName:'Professional admin fixture',email:randomUUID()+'@example.invalid',passwordHash:'fixture'}});
  const issue=async(account:typeof user)=>env.SESSION_COOKIE_NAME+'='+(await sessionService.issue({userId:account.id,tenantId:tenant.id,role:account.role,passwordHash:'fixture'})).token;
  const cookie=await issue(user),adminCookie=await issue(admin),path='/api/v1/profiles';
  const get=(query:Record<string,string>)=>request(app).get(path+'/masters').set('Cookie',cookie).query(query);
  let profile=(await request(app).get(path+'/me').set('Cookie',cookie).expect(200)).body.data;
  const patch=(section:string,values:Record<string,unknown>)=>request(app).patch(path+'/me/PROFESSIONAL').set('Origin',env.allowedOrigins[0]).set('Cookie',cookie).send({revision:profile.revision,section,values});
  await patch('Account',{useMobileForWhatsapp:true,whatsapp:phone}).expect(422);
  await prisma.user.update({where:{id:user.id},data:{phoneVerifiedAt:new Date()}});
  const maps='https://www.google.com/maps?q=30.6942,76.8606';
  profile=(await patch('Account',{useMobileForWhatsapp:true,whatsapp:phone,googleMapsUrl:maps}).expect(200)).body.data;
  assert.equal(profile.values.whatsapp,phone);assert.equal(profile.values.latitude,30.6942);assert.equal(profile.values.longitude,76.8606);
  const movedMaps='https://www.google.com/maps?q=30.3365,76.8666';
  profile=(await patch('Account',{googleMapsUrl:movedMaps}).expect(200)).body.data;
  assert.equal(profile.values.googleMapsUrl,movedMaps);assert.equal(profile.values.latitude,30.3365);assert.equal(profile.values.longitude,76.8666);
  const country=(await get({kind:'COUNTRY',q:'India'}).expect(200)).body.data.items.find((i:{code:string})=>i.code==='IN');
  const state=(await get({kind:'STATE',parentId:country.id,q:'Haryana'}).expect(200)).body.data.items[0];
  let cursor='',ids:string[]=[];let pages=0;
  do{const response=(await get({kind:'CITY',parentId:state.id,...(cursor?{cursor}:{})}).expect(200)).body.data;ids.push(...response.items.map((i:{id:string})=>i.id));cursor=response.next;assert(++pages<20);}while(cursor);
  assert(ids.length>50);assert.equal(new Set(ids).size,ids.length);assert.equal(ids.length,catalogRegionCities('IN','Haryana').length);
  profile=(await patch('Service area',{country:country.id,state:state.id,citiesServed:[ids[0]],localityText:'Sector 7, Model Town'}).expect(200)).body.data;
  assert.equal(profile.values.localityText,'Sector 7, Model Town');
  const qualifications=(await get({kind:'QUALIFICATION'}).expect(200)).body.data;assert(qualifications.next||qualifications.items.length>40);
  const degree=(await get({kind:'QUALIFICATION',q:'Bachelor of Architecture'}).expect(200)).body.data.items[0];assert(degree);
  profile=(await patch('Experience',{yearsExperience:8,qualifications:[{type:degree.id,institution:'Fixture University',specialization:'Architecture',year:2018}]}).expect(200)).body.data;
  assert.equal(profile.values.qualifications[0].type,degree.id);
  await request(app).post(path+'/masters').set('Origin',env.allowedOrigins[0]).set('Cookie',cookie).send({kind:'PROFESSIONAL_CATEGORY',code:'FIXTURE',name:'Fixture consultant'}).expect(403);
  const created=(await request(app).post(path+'/masters').set('Origin',env.allowedOrigins[0]).set('Cookie',adminCookie).send({kind:'PROFESSIONAL_CATEGORY',code:'FIXTURE',name:'Fixture consultant'}).expect(201)).body.data;
  assert.equal(created.active,false);
  await request(app).patch(path+'/masters/'+created.id).set('Origin',env.allowedOrigins[0]).set('Cookie',adminCookie).send({active:true}).expect(200);
  assert((await get({kind:'PROFESSIONAL_CATEGORY',q:'Fixture consultant'}).expect(200)).body.data.items.some((i:{id:string})=>i.id===created.id));
  await request(app).patch(path+'/masters/'+created.id).set('Origin',env.allowedOrigins[0]).set('Cookie',adminCookie).send({name:'Renamed consultant'}).expect(200);
  assert((await get({kind:'PROFESSIONAL_CATEGORY',q:'Renamed consultant'}).expect(200)).body.data.items.some((i:{id:string})=>i.id===created.id));
  await request(app).patch(path+'/masters/'+created.id).set('Origin',env.allowedOrigins[0]).set('Cookie',adminCookie).send({active:false}).expect(200);
  assert.equal((await get({kind:'PROFESSIONAL_CATEGORY',q:'Renamed consultant'}).expect(200)).body.data.items.length,0);
  await patch('Practice',{subcategory:'removed'}).expect(422);
 }finally{
  await prisma.masterItemChange.deleteMany({where:{tenantId:tenant.id}});
  await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
  await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
  await prisma.tenant.delete({where:{id:tenant.id}});
 }
});
