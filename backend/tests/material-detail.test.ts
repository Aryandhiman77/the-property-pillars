import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import request from 'supertest';
import {collectionSchemas,collectionConfigs} from '../src/workspace/config.js';
import {publicDataFor} from '../src/workspace/router.js';
import {materialDiscovery} from '../src/workspace/material-discovery.js';
import {prisma} from '../src/database/prisma.js';
import {app} from '../src/app.js';
import {env} from '../src/config/env.js';
import {sessionService} from '../src/services/session.service.js';
import {contentModerationProvider} from '../src/workspace/moderation-provider.js';

test('material descriptions retain CKEditor formatting and remove unsafe HTML',()=>{
 const input='<h2>Applications</h2><p><strong>RCC work</strong> and <em>foundations</em>.</p><ul><li>Durable</li></ul><script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">bad link</a>';
 const data=collectionSchemas.materialProducts.parse({descriptionHtml:input});
 assert.match(data.descriptionHtml!,/<strong>RCC work<\/strong>/);assert.match(data.descriptionHtml!,/<ul><li>Durable/);
 assert.doesNotMatch(data.descriptionHtml!,/script|onerror|javascript:|<img/);
 assert.doesNotMatch(String(publicDataFor(collectionConfigs.materialProducts,{descriptionHtml:input}).descriptionHtml),/script|onerror|javascript:|<img/);
});
test('material discovery isolates published materials and suppliers; rich descriptions survive saving',{skip:process.env.RUN_MATERIAL_DETAIL_CHECK!=='1'},async t=>{
 assert(['localhost','127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname));
 const tenant=await prisma.tenant.create({data:{name:'Material details isolated check'}});
 try{
  const vendor=async(name:string,suspended=false)=>prisma.user.create({data:{tenantId:tenant.id,role:'VENDOR',fullName:name,email:randomUUID()+'@example.invalid',passwordHash:'fixture',domainProfiles:{create:{role:'VENDOR',verification:suspended?'SUSPENDED':'NOT_SUBMITTED',vendorProfile:{create:{businessName:name}}}}}});
  const owner=await vendor('Fixture Supplier A'),other=await vendor('Fixture Supplier B'),suspended=await vendor('Suspended supplier',true);
  const product=async(userId:string,title:string,status='PUBLISHED',category='CEMENT',publicAt:Date|null=new Date())=>prisma.workspaceItem.create({data:{tenantId:tenant.id,ownerId:userId,collection:'MATERIAL_PRODUCTS',title,status,publicAt,description:'Fixture construction product description.',data:{category,brand:'Fixture brand',unit:'BAG',pricingType:'ON_REQUEST',summary:'Short description unchanged.'}}});
  const target=await product(owner.id,'Target cement'),similar=await product(other.id,'Other cement');
  const hidden=await product(other.id,'Private draft','DRAFT'),withoutDate=await product(other.id,'Unpublished cement','PUBLISHED','CEMENT',null),suspendedItem=await product(suspended.id,'Suspended supplier cement');
  await product(other.id,'Other tiles','PUBLISHED','TILES');
  const discovery=await materialDiscovery(tenant.id,target.id);assert(discovery);assert.equal(discovery.supplier.id,owner.id);assert.equal(discovery.supplier.verified,false);assert.equal(discovery.supplier.productCount,1);assert.equal(discovery.supplier.hasPhone,false);
  assert.deepEqual(discovery.similar.map(r=>r.id),[similar.id]);assert.deepEqual(discovery.suppliers.map(s=>s.id),[other.id]);assert.equal(discovery.suppliers[0].productCount,2);
  for(const id of [hidden.id,withoutDate.id,suspendedItem.id])assert.equal(await materialDiscovery(tenant.id,id),null);
  const session=await sessionService.issue({userId:owner.id,tenantId:tenant.id,role:'VENDOR',passwordHash:'fixture'}),cookie=env.SESSION_COOKIE_NAME+'='+session.token;
  const moderation=t.mock.method(contentModerationProvider,'check',async()=>[]);
  try{
   const result=await request(app).post('/api/v1/workspace/materialProducts').set('Cookie',cookie).send({title:'Rich description fixture',description:'Strong construction cement for foundations and structural work.',status:'DRAFT',data:{category:'CEMENT',brand:'Fixture',unit:'BAG',pricingType:'ON_REQUEST',descriptionHtml:'<h2>Product benefits</h2><p><strong>Strong cement</strong> for foundations.</p><script>alert(1)</script>',summary:'The original short description.'}}).expect(201);
   assert.match(result.body.data.data.descriptionHtml,/<strong>Strong cement<\/strong>/);assert.doesNotMatch(result.body.data.data.descriptionHtml,/script/);
   const saved=await prisma.workspaceItem.findUniqueOrThrow({where:{id:result.body.data.id}});assert.equal((saved.data as {summary:string}).summary,'The original short description.');assert.match((saved.data as {descriptionHtml:string}).descriptionHtml,/<h2>Product benefits/);
  }finally{moderation.mock.restore();}
 }finally{
  await prisma.workspaceItem.deleteMany({where:{tenantId:tenant.id}});
  await prisma.domainProfile.deleteMany({where:{user:{tenantId:tenant.id}}});
  await prisma.productSpecificationDefinition.deleteMany({where:{tenantId:tenant.id}});
  await prisma.tenant.delete({where:{id:tenant.id}});
 }
});
