import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomInt,randomUUID} from 'node:crypto';
import {rm} from 'node:fs/promises';
import {join} from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import {env} from '../src/config/env.js';
import {prisma} from '../src/database/prisma.js';
import {app} from '../src/app.js';
import {sessionService} from '../src/services/session.service.js';
import {ensureCatalog} from '../src/profiles/masters.js';
import {publicMaterialCategories,materialSupplierDetails,publicMaterialSuppliers} from '../src/materials/supplier-directory.js';
import {applyCategoryImport} from '../src/materials/category-import.js';
import {uploadDirectory,isImagePurpose} from '../src/uploads/images.js';

test('category uploads use a dedicated image purpose',()=>{assert(isImagePurpose('materialCategories:imageUrl'));assert(!isImagePurpose('materialCategories:videoUrl'));});
test('supplier categories, related cards and admin images use scoped public data',{skip:process.env.RUN_SUPPLIER_PROFILE_CHECK!=='1'},async()=>{
 assert(['127.0.0.1','localhost'].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:'Supplier profile isolated verification',isDemo:false}}),foreign=await prisma.tenant.create({data:{name:'Supplier image isolation verification',isDemo:false}});
 const previousPublicTenant=env.PUBLIC_TENANT_ID;let imageName:string|undefined;
 try{
  await ensureCatalog(tenant.id);env.PUBLIC_TENANT_ID=tenant.id;
  const user=async(role:'ADMIN'|'VENDOR'|'BUYER',name:string,tenantId=tenant.id)=>prisma.user.create({data:{tenantId,role,fullName:name,email:randomUUID()+'@example.invalid',phone:name==='Fixture material supplier'?'+1202'+randomInt(0,10_000_000).toString().padStart(7,'0'):null,passwordHash:'fixture'}});
  const admin=await user('ADMIN','Fixture category administrator'),seller=await user('VENDOR','Fixture material supplier'),peer=await user('VENDOR','Fixture peer supplier'),suspended=await user('VENDOR','Suspended supplier'),buyer=await user('BUYER','Fixture buyer'),otherAdmin=await user('ADMIN','Foreign administrator',foreign.id);
  const cookie=async(u:typeof admin)=>env.SESSION_COOKIE_NAME+'='+(await sessionService.issue({userId:u.id,tenantId:u.tenantId,role:u.role,passwordHash:'fixture'})).token;
  const adminCookie=await cookie(admin),vendorCookie=await cookie(seller),foreignCookie=await cookie(otherAdmin);
  for(const u of [seller,peer,suspended])await prisma.domainProfile.create({data:{userId:u.id,role:'VENDOR',verification:u.id===suspended.id?'SUSPENDED':'NOT_SUBMITTED',vendorProfile:{create:{businessName:u.fullName,delivery:true,address:'Fixture address',localityText:'Fixture locality'}}}});
  const photo=await sharp({create:{width:400,height:300,channels:3,background:'#e4f3e8'}}).png().toBuffer();
  await request(app).post('/api/v1/uploads').set('Cookie',vendorCookie).set('Content-Type','image/png').set('X-Upload-Purpose','materialCategories:imageUrl').send(photo).expect(403);
  const upload=await request(app).post('/api/v1/uploads').set('Cookie',adminCookie).set('Content-Type','image/png').set('X-Upload-Purpose','materialCategories:imageUrl').set('X-Staged-Upload','1').send(photo).expect(201);
  const imageUrl=upload.body.data.url;imageName=imageUrl.split('/').at(-1);assert.match(imageName!,/^[a-f0-9]{64}\.webp$/);
  await request(app).post('/api/v1/profiles/masters').set('Cookie',vendorCookie).send({kind:'MATERIAL_CATEGORY',name:'Forbidden category',code:'FORBIDDEN_IMAGE'}).expect(403);
  await request(app).post('/api/v1/profiles/masters').set('Cookie',foreignCookie).send({kind:'MATERIAL_CATEGORY',name:'Foreign category',code:'FOREIGN_IMAGE',imageUrl}).expect(422);
  const created=await request(app).post('/api/v1/profiles/masters').set('Cookie',adminCookie).send({kind:'MATERIAL_CATEGORY',name:'Fixture building material',code:'FIXTURE_BUILDING_MATERIAL',imageUrl}).expect(201);const category=created.body.data;
  await request(app).get(imageUrl).expect(200);await request(app).get(imageUrl).set('Cookie',foreignCookie).expect(404);
  const product=async(ownerId:string,title:string,status='PUBLISHED',publicAt:Date|null=new Date(),normalized=true)=>{
   const item=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId,collection:'MATERIAL_PRODUCTS',status,publicAt,title,data:{category:category.code,mediaUrls:['https://example.invalid/material.webp']}}});
   if(normalized)await prisma.materialProduct.create({data:{id:item.id,tenantId:tenant.id,categoryId:category.id}});return item;
  };
  await product(seller.id,'Current material');await product(peer.id,'Matching material');await product(peer.id,'Legacy material','OUT_OF_STOCK',new Date(),false);await product(peer.id,'Draft material','DRAFT');await product(peer.id,'Unpublished material','PUBLISHED',null);await product(suspended.id,'Suspended material');
  const order=await prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:buyer.id,targetUserId:seller.id,collection:'SERVICE_INQUIRIES',status:'ACCEPTED',title:'Completed material enquiry',data:{internalNotes:'PRIVATE_NOTE_NEVER_PUBLIC'}}});
  await prisma.advertiserReview.create({data:{tenantId:tenant.id,advertiserId:seller.id,reviewerId:buyer.id,inquiryId:order.id,stars:4,title:'Fixture review',body:'Fixture completed enquiry review.'}});
  const categories=await publicMaterialCategories(tenant.id);assert.equal(categories.find(c=>c.id===category.id)?.count,3);assert.equal(categories.find(c=>c.id===category.id)?.imageUrl,imageUrl);assert(categories.some(c=>c.count===0));
  const supplier=await materialSupplierDetails(tenant.id,seller.id);assert(supplier);assert.equal(supplier.categories[0].count,1);assert.equal(supplier.rating,4);assert.equal(supplier.reviewCount,1);assert.equal(supplier.completedOrders,1);assert.equal(supplier.delivery,true);assert.deepEqual(supplier.similar.map(s=>s.id),[peer.id]);assert.equal(supplier.similar[0].productCount,2);assert.equal(supplier.similar[0].verified,false);assert.doesNotMatch(JSON.stringify(supplier),/PRIVATE_NOTE_NEVER_PUBLIC|passwordHash/);assert(seller.phone);assert(!JSON.stringify(supplier).includes(seller.phone));
  const directory=await publicMaterialSuppliers(tenant.id,'',1);assert.equal(directory.total,2);assert.equal((await publicMaterialSuppliers(tenant.id,'Fixture peer',1)).total,1);assert.equal(await materialSupplierDetails(tenant.id,suspended.id),null);
  await prisma.$transaction(tx=>applyCategoryImport(tx,tenant.id,'name,code\nRenamed fixture material,FIXTURE_BUILDING_MATERIAL\n'));assert.equal((await prisma.masterItem.findUniqueOrThrow({where:{id:category.id}})).imageUrl,imageUrl);
  await request(app).patch('/api/v1/profiles/masters/'+category.id).set('Cookie',adminCookie).send({active:false}).expect(409);
  const dependencyReview=(await request(app).get('/api/v1/profiles/masters/'+category.id+'/review').set('Cookie',adminCookie).expect(200)).body.data;
  assert(dependencyReview.dependencies.references.length>0);
  await request(app).patch('/api/v1/profiles/masters/'+category.id).set('Cookie',adminCookie).send({active:false,acknowledgeDependencies:true}).expect(200);assert(!(await publicMaterialCategories(tenant.id)).some(c=>c.id===category.id));await request(app).get(imageUrl).expect(404);
  await request(app).patch('/api/v1/profiles/masters/'+category.id).set('Cookie',adminCookie).send({active:true,imageUrl:null}).expect(200);assert.equal((await prisma.masterItem.findUniqueOrThrow({where:{id:category.id}})).imageUrl,null);
 }finally{
  env.PUBLIC_TENANT_ID=previousPublicTenant;
  const testIds=[tenant.id,foreign.id];await prisma.masterItemChange.deleteMany({where:{tenantId:{in:testIds}}});await prisma.advertiserReview.deleteMany({where:{tenantId:{in:testIds}}});await prisma.workspaceItem.deleteMany({where:{tenantId:{in:testIds}}});await prisma.domainProfile.deleteMany({where:{user:{tenantId:{in:testIds}}}});await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:{in:testIds}}});await prisma.tenant.deleteMany({where:{id:{in:testIds}}});
  if(imageName&&/^[a-f0-9]{64}\.webp$/.test(imageName))await Promise.all([rm(join(uploadDirectory,imageName),{force:true}),rm(join(uploadDirectory,imageName+'.json'),{force:true})]);
 }
});
