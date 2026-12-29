import {Prisma} from '@prisma/client';
import {prisma as db} from '../database/prisma.js';
import {ensureCatalog} from '../profiles/masters.js';
import {advertiserRatings,successfulInquiryStatuses} from '../workspace/advertiser-ratings.js';
import {scopedMaterialCategoryCounts,type MaterialSearch} from '../workspace/material-directory.js';
import {defaultDiscoveryPlaces} from '../workspace/discovery-order.js';
import {supplierCover} from './supplier-cover.js';
import {catalogueRows} from '../profiles/catalogue.js';

const visible=(tenantId:string):Prisma.WorkspaceItemWhereInput=>({tenantId,collection:'MATERIAL_PRODUCTS',status:{in:['PUBLISHED','OUT_OF_STOCK']},publicAt:{not:null},owner:{tenantId,role:'VENDOR',status:'ACTIVE',domainProfiles:{none:{role:'VENDOR',verification:'SUSPENDED'}}}});
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const unique=(v:string[])=>[...new Set(v.filter(Boolean))];
const publicProductSql=(tenantId:string)=>Prisma.sql`w."tenantId"=${tenantId} AND w.collection='MATERIAL_PRODUCTS' AND w.status IN ('PUBLISHED','OUT_OF_STOCK') AND w."publicAt" IS NOT NULL AND u."tenantId"=${tenantId} AND u.role='VENDOR' AND u.status='ACTIVE' AND NOT EXISTS (SELECT 1 FROM "DomainProfile" d WHERE d."userId"=u.id AND d.role='VENDOR' AND d.verification='SUSPENDED')`;

/** Every active admin category is included, even when it has no public products. */
export async function publicMaterialCategories(tenantId:string,ownerId?:string,scope?:MaterialSearch){
  if(scope&&!scope.place.length)scope={...scope,place:defaultDiscoveryPlaces(scope)};
  await ensureCatalog(tenantId);
  const [categories,counts]=await Promise.all([
    catalogueRows(tenantId,['MATERIAL_CATEGORY'],{country:scope?.country}).then(rows=>rows.map(({id,name,code,imageUrl,materialGroup})=>({id,name,code,imageUrl,materialGroup}))),
    scope ? Promise.resolve([] as {id:string;count:number;photo:string|null}[]) : db.$queryRaw<{id:string;count:number;photo:string|null}[]>`SELECT COALESCE(p."categoryId",c.id) AS id,COUNT(*)::int AS count,
      (array_agg(w.data->'mediaUrls'->>0 ORDER BY w."publicAt" DESC,w.id) FILTER (WHERE w.data->'mediaUrls'->>0 ~ '(\\.webp|\\.png|\\.jpe?g)([?#].*)?$'))[1] AS photo
      FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" LEFT JOIN "MaterialProduct" p ON p.id=w.id
      LEFT JOIN "MasterItem" c ON p."categoryId" IS NULL AND c."tenantId"=w."tenantId" AND c.kind='MATERIAL_CATEGORY' AND (c.code=w.data->>'category' OR c.id=w.data->>'category')
      WHERE ${publicProductSql(tenantId)} ${ownerId?Prisma.sql`AND w."ownerId"=${ownerId}`:Prisma.empty} GROUP BY COALESCE(p."categoryId",c.id)`,
  ]);
  const scoped=scope?await scopedMaterialCategoryCounts(tenantId,scope):undefined;
  return categories.map(category=>{const count=scoped?scoped.find(row=>row.code===category.code||row.code===category.id):counts.find(row=>row.id===category.id);return {...category,count:count?.count??0,productImage:count?.photo??null};})
    .filter(category=>(!scope?.materialGroup||category.materialGroup===scope.materialGroup)&&(!scope||(!scope.place.length&&!scope.country)||category.count>0));
}

export async function materialSupplierDetails(tenantId:string,id:string){
  const user=await db.user.findFirst({where:{id,tenantId,role:'VENDOR',status:'ACTIVE',domainProfiles:{none:{role:'VENDOR',verification:'SUSPENDED'}}},select:{id:true,domainProfiles:{where:{role:'VENDOR'},take:1,select:{verification:true,vendorProfile:{select:{delivery:true,radius:true,businessType:true}},choices:{where:{field:{in:['city','deliveryCities']}},select:{master:{select:{name:true}}}},files:{where:{field:'businessProof'},select:{id:true}}}}}});
  if(!user||!await db.workspaceItem.count({where:{...visible(tenantId),ownerId:id}}))return null;
  const profile=user.domainProfiles[0];
  const [categories,ratings,completedOrders]=await Promise.all([
    publicMaterialCategories(tenantId,id),advertiserRatings(tenantId,[id]),
    db.workspaceItem.count({where:{tenantId,collection:'SERVICE_INQUIRIES',targetUserId:id,status:{in:successfulInquiryStatuses}}}),
  ]);
  const supplied=categories.filter(c=>c.count>0),cities=unique(profile?.choices.map(c=>c.master.name.toLowerCase())??[]),categoryIds=supplied.map(c=>c.id),codes=supplied.map(c=>c.code);
  const local=cities.length?Prisma.sql`lower(w.data->>'city') IN (${Prisma.join(cities)})`:Prisma.sql`false`;
  const matching=categoryIds.length?Prisma.sql`(p."categoryId" IN (${Prisma.join(categoryIds)}) OR w.data->>'category' IN (${Prisma.join([...categoryIds,...codes])}))`:Prisma.sql`false`;
  const candidates=await db.$queryRaw<{id:string;count:number}[]>`SELECT u.id,COUNT(*)::int AS count FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" LEFT JOIN "MaterialProduct" p ON p.id=w.id
    WHERE ${publicProductSql(tenantId)} AND u.id<>${id} GROUP BY u.id
    ORDER BY bool_or(${local}) DESC,SUM(CASE WHEN ${matching} THEN 1 ELSE 0 END) DESC,COUNT(*) DESC,u.id LIMIT 4`;
  return {categories:supplied,...(ratings.get(id)??{rating:null,reviewCount:0}),completedOrders,
    delivery:profile?.vendorProfile?.delivery??null,deliveryRadius:profile?.vendorProfile?.radius??null,businessType:profile?.vendorProfile?.businessType??null,documentCount:profile?.files.length??0,
    similar:await supplierCards(tenantId,candidates)};
}

async function supplierCards(tenantId:string,candidates:{id:string;count:number}[]){
  const ids=candidates.map(c=>c.id);
  if(!ids.length)return [];
  const [others,scores,orders]=await Promise.all([
    db.user.findMany({where:{tenantId,id:{in:ids}},select:{id:true,fullName:true,aboutMe:true,profileLogoUrl:true,profileLocation:true,domainProfiles:{where:{role:'VENDOR'},take:1,select:{verification:true,vendorProfile:{select:{businessName:true,about:true,localityText:true}},choices:{where:{field:{in:['city','categories']}},select:{field:true,master:{select:{name:true}}}},files:{where:{field:'cover',visibility:'PUBLIC'},orderBy:{createdAt:'desc'},take:1,select:{id:true}}}},ownedItems:{where:visible(tenantId),orderBy:[{publicAt:'desc'},{id:'asc'}],take:1,select:{id:true,title:true,data:true,materialProduct:{select:{category:{select:{name:true}}}}}}}}),
    advertiserRatings(tenantId,ids),db.workspaceItem.groupBy({by:['targetUserId'],where:{tenantId,collection:'SERVICE_INQUIRIES',targetUserId:{in:ids},status:{in:successfulInquiryStatuses}},_count:{_all:true}}),
  ]);
  return candidates.flatMap(candidate=>{const other=others.find(o=>o.id===candidate.id);if(!other||!other.ownedItems[0])return [];const p=other.domainProfiles[0],v=p?.vendorProfile;return [{id:other.id,name:v?.businessName||other.fullName,logo:other.profileLogoUrl,...supplierCover(p?.files[0]?.id,(other.ownedItems[0].data as Prisma.JsonObject).mediaUrls),verified:p?.verification==='VERIFIED',about:other.aboutMe||v?.about||'',location:unique([v?.localityText??'',...(p?.choices.filter(c=>c.field==='city').map(c=>c.master.name)??[])]).join(', ')||other.profileLocation||'',categories:unique([...(p?.choices.filter(c=>c.field==='categories').map(c=>c.master.name)??[]),other.ownedItems[0].materialProduct?.category?.name??'']).slice(0,4),productCount:candidate.count,...(scores.get(other.id)??{rating:null,reviewCount:0}),completedOrders:orders.find(o=>o.targetUserId===other.id)?._count._all??0,materialId:other.ownedItems[0].id,materialTitle:other.ownedItems[0].title}];});
}

export async function publicMaterialSuppliers(tenantId:string,q:string,page:number){
  const where:Prisma.UserWhereInput={tenantId,role:'VENDOR',status:'ACTIVE',domainProfiles:{none:{role:'VENDOR',verification:'SUSPENDED'}},ownedItems:{some:visible(tenantId)},...(q?{OR:[{fullName:{contains:q,mode:'insensitive'}},{profileLocation:{contains:q,mode:'insensitive'}},{domainProfiles:{some:{role:'VENDOR',vendorProfile:{businessName:{contains:q,mode:'insensitive'}}}}}]}:{})};
  const [users,total]=await Promise.all([db.user.findMany({where,orderBy:[{fullName:'asc'},{id:'asc'}],skip:(page-1)*20,take:20,select:{id:true,_count:{select:{ownedItems:{where:visible(tenantId)}}}}}),db.user.count({where})]);
  return {items:await supplierCards(tenantId,users.map(user=>({id:user.id,count:user._count.ownedItems}))),total,page,pageSize:20};
}
