import {Prisma} from '@prisma/client';
import {normalizeContactPhone} from '@the-property-pillar/contracts';
import {workspacePrisma as db} from './db.js';
import {advertiserRatings} from './advertiser-ratings.js';
import {collectionConfigs} from './config.js';
import {sanitizePropertyHtml} from './property-content.js';
import {supplierCover} from '../materials/supplier-cover.js';

const text=(value:unknown)=>typeof value==='string'?value.trim():'';
const selection={id:true,title:true,description:true,status:true,data:true,ownerId:true,publicAt:true,
  materialProduct:{select:{categoryId:true,category:{select:{name:true}},unit:{select:{name:true}}}},
  owner:{select:{id:true,fullName:true,profileLogoUrl:true,profileLocation:true,phone:true,featuredAt:true,
    domainProfiles:{where:{role:'VENDOR' as const,verification:{not:'SUSPENDED' as const}},take:1,select:{verification:true,
      vendorProfile:{select:{businessName:true,localityText:true,address:true}},
      choices:{where:{field:{in:['city','state']}},select:{field:true,master:{select:{name:true}}}},
      files:{where:{field:'cover',visibility:'PUBLIC' as const},orderBy:{createdAt:'desc' as const},take:1,select:{id:true}},
    }},
  }},
} satisfies Prisma.WorkspaceItemSelect;
type Product=Prisma.WorkspaceItemGetPayload<{select:typeof selection}>;
const visible=(tenantId:string):Prisma.WorkspaceItemWhereInput=>({tenantId,collection:'MATERIAL_PRODUCTS',status:{in:['PUBLISHED','OUT_OF_STOCK']},publicAt:{not:null},owner:{tenantId,role:'VENDOR',status:'ACTIVE',domainProfiles:{none:{role:'VENDOR',verification:'SUSPENDED'}}}});
function card(row:Product){
  const data=row.data as Prisma.JsonObject;
  const keys=collectionConfigs.materialProducts.publicDataKeys??[];
  const safe=Object.fromEntries(keys.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]));
  if(typeof safe.descriptionHtml==='string')safe.descriptionHtml=sanitizePropertyHtml(safe.descriptionHtml);
  return {id:row.id,title:row.title,description:row.description,status:row.status,data:{...safe,categoryLabel:row.materialProduct?.category?.name,unitLabel:row.materialProduct?.unit?.name,advertiserId:row.ownerId}};
}
export async function materialDiscovery(tenantId:string,id:string){
  const target=await db.workspaceItem.findFirst({where:{...visible(tenantId),id},select:selection});
  if(!target)return null;
  const data=target.data as Prisma.JsonObject,category=text(data.category);
  const categoryWhere:Prisma.WorkspaceItemWhereInput=target.materialProduct?.categoryId
    ? {OR:[{materialProduct:{categoryId:target.materialProduct.categoryId}},...(category?[{data:{path:['category'],equals:category}}]:[])]}
    : category?{data:{path:['category'],equals:category}}:{};
  const [matching,other]=await Promise.all([
    db.workspaceItem.findMany({where:{AND:[visible(tenantId),categoryWhere,{id:{not:id}}]},select:selection,orderBy:[{publicAt:'desc'},{id:'asc'}],take:40}),
    db.workspaceItem.findMany({where:{AND:[visible(tenantId),categoryWhere,{ownerId:{not:target.ownerId}}]},distinct:['ownerId'],select:selection,orderBy:[{publicAt:'desc'},{id:'asc'}],take:4}),
  ]);
  const city=text(data.city),brand=text(data.brand);
  const score=(row:Product)=>{const d=row.data as Prisma.JsonObject;return (brand&&text(d.brand)===brand?4:0)+(city&&text(d.city)===city?2:0)+(Array.isArray(d.mediaUrls)&&d.mediaUrls.length?1:0);};
  const similar=matching.sort((a,b)=>score(b)-score(a)).slice(0,6);
  const ids=[...new Set([target.ownerId,...other.map(row=>row.ownerId)].filter((v):v is string=>Boolean(v)))];
  const [ratings,counts]=await Promise.all([advertiserRatings(tenantId,ids),db.workspaceItem.groupBy({by:['ownerId'],where:{...visible(tenantId),ownerId:{in:ids}},_count:{_all:true}})]);
  function supplier(row:Product){
    const owner=row.owner!;const profile=owner.domainProfiles[0],vendor=profile?.vendorProfile,d=row.data as Prisma.JsonObject;
    const location=[...new Set([vendor?.localityText,...(profile?.choices??[]).filter(c=>c.field==='city'||c.field==='state').map(c=>c.master.name)].filter(Boolean))].join(', ')||owner.profileLocation||[text(d.city),text(d.state)].filter(Boolean).join(', ');
    const rating=ratings.get(owner.id);
    return {id:owner.id,name:vendor?.businessName||owner.fullName,logo:owner.profileLogoUrl,
      ...supplierCover(profile?.files[0]?.id,d.mediaUrls),location,
      verified:profile?.verification==='VERIFIED',featured:Boolean(owner.featuredAt),rating:rating?.rating??null,reviewCount:rating?.reviewCount??0,
      productCount:counts.find(c=>c.ownerId===owner.id)?._count._all??0,materialId:row.id,materialTitle:row.title,
      hasPhone:d.publicContactConsent!==false&&Boolean(normalizeContactPhone(text(d.photoEnquiryPhone)||owner.phone||'')),
    };
  }
  return {supplier:supplier(target),similar:similar.map(card),suppliers:other.map(supplier)};
}
