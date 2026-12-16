import {Prisma} from "@prisma/client";
import {prisma} from "../database/prisma.js";
import {advertiserRatings} from "../workspace/advertiser-ratings.js";
import {listingContactChannels,sharedBusinessContact} from "../workspace/listing-profile.js";

export type DealerCardDetails = {
  coverUrl?:string; locations:string[]; yearsExperience?:number; agencyName?:string;
  coverSource?:"profile"|"office"|"property";coverFallbackUrl?:string;whatsappHref?:string;
  propertyCount:number; saleCount:number; rentCount:number;
  rating?:number;reviewCount?:number;
  contact?:{id:string;advertiserId:string;phone:boolean;whatsapp:boolean};
};

/** Public imagery, business WhatsApp and listing totals. Private phone numbers stay in the contact flow. */
export async function publicDealerCardDetails(tenantId:string, ownerIds:string[]) {
  return publicProfileCardDetails(tenantId,ownerIds,"DEALER");
}

export async function publicBuilderCardDetails(tenantId:string, ownerIds:string[]) {
  return publicProfileCardDetails(tenantId,ownerIds,"BUILDER");
}

async function publicProfileCardDetails(tenantId:string, ownerIds:string[],role:"DEALER"|"BUILDER") {
  const result=new Map<string,DealerCardDetails>();
  const ids=[...new Set(ownerIds)];
  if(!ids.length)return result;
  const [profiles,counts,ratings]=await Promise.all([
    prisma.domainProfile.findMany({where:{role,userId:{in:ids},verification:{not:"SUSPENDED"},user:{tenantId,role,status:"ACTIVE"}},
      select:{userId:true,files:{where:{field:"cover",visibility:"PUBLIC",category:"IMAGE"},orderBy:[{createdAt:"desc"},{id:"desc"}],take:1,select:{id:true}},
        dealerProfile:{select:{agencyName:true,yearsExperience:true,locationsServed:true,whatsapp:true,establishedYear:true}},
        builderProfile:{select:{brandName:true,establishedYear:true,whatsapp:true}},
        choices:{where:{field:"cities"},select:{master:{select:{name:true}}}}}}),
    prisma.$queryRaw<{ownerId:string;total:number;sale:number;rent:number;propertyCover?:string;officeCover?:string;cities?:string[];localities?:string[];contactListings?:{id:string;contactPhone?:unknown;whatsappPhone?:unknown;shareContactWithEnquirers?:unknown;contacts?:unknown}[]}[]>(Prisma.sql`
      SELECT w."ownerId",COUNT(*)::int AS total,
        jsonb_agg(jsonb_build_object('id',w.id,'contactPhone',w.data->'contactPhone','whatsappPhone',w.data->'whatsappPhone',
          'shareContactWithEnquirers',w.data->'shareContactWithEnquirers','contacts',w.data#>'{sourceListing,relatedBusinessContacts}')
          ORDER BY w."publicAt" DESC,w.id DESC) AS "contactListings",
        COUNT(*) FILTER (WHERE COALESCE(p."transactionType",w.data->>'listingIntent')='SALE')::int AS sale,
        COUNT(*) FILTER (WHERE COALESCE(p."transactionType",w.data->>'listingIntent') IN ('RENT','LEASE'))::int AS rent,
        (array_agg(NULLIF(w.data->'mediaUrls'->>0,'') ORDER BY w."publicAt" DESC,w.id)
          FILTER (WHERE NULLIF(w.data->'mediaUrls'->>0,'') IS NOT NULL))[1] AS "propertyCover",
        (array_agg(NULLIF(w.data#>>'{sourceListing,publisherOffice,images,0,url}','') ORDER BY w."publicAt" DESC,w.id)
          FILTER (WHERE NULLIF(w.data#>>'{sourceListing,publisherOffice,images,0,url}','') IS NOT NULL))[1] AS "officeCover",
        array_remove(array_agg(DISTINCT NULLIF(TRIM(w.data->>'city'),'')),NULL) AS cities,
        array_remove(array_agg(DISTINCT NULLIF(TRIM(w.data->>'locality'),'')),NULL) AS localities
      FROM "WorkspaceItem" w LEFT JOIN "Property" p ON p.id=w.id
      WHERE w."tenantId"=${tenantId} AND w."ownerId" IN (${Prisma.join(ids)})
        AND w.collection='PROPERTIES' AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL
      GROUP BY w."ownerId"`),
    advertiserRatings(tenantId,ids),
  ]);
  await Promise.all(ids.map(async id=>{
    const profile=profiles.find(row=>row.userId===id),count=counts.find(row=>row.ownerId===id);
    const details=profile?.dealerProfile,builder=profile?.builderProfile;
    const agencyName=role==="BUILDER"?builder?.brandName:details?.agencyName;
    const established=role==="BUILDER"?builder?.establishedYear:details?.establishedYear;
    const yearsExperience=details?.yearsExperience??(established&&established<=new Date().getUTCFullYear()?new Date().getUTCFullYear()-established:undefined);
    const locations=role==="BUILDER"?(profile?.choices?.map(choice=>choice.master.name)??[]):Array.isArray(details?.locationsServed)?details.locationsServed.flatMap(value=>
      value&&typeof value==="object"&&!Array.isArray(value)&&typeof value.value==="string"&&value.value.trim()?[value.value.trim()]:[]):[];
    const profileCover=profile?.files[0]?"/api/v1/profiles/files/"+profile.files[0].id:undefined;
    const fallback=count?.officeCover||count?.propertyCover;
    const whatsapp=(role==="BUILDER"?builder?.whatsapp:details?.whatsapp)?.replace(/[\s()-]/g,"");
    const listings=count?.contactListings??[];
    const business=listings.length?await sharedBusinessContact(tenantId,id):{};
    const contacts=listings.map(listing=>{
      const channels=listingContactChannels(id,listing,listing.contacts,true);
      return {id:listing.id,advertiserId:id,phone:Boolean(business.phone||channels.phone),whatsapp:Boolean(business.whatsapp||channels.whatsapp)};
    });
    const contact=contacts.find(item=>item.phone&&item.whatsapp)??contacts.find(item=>item.phone||item.whatsapp)??contacts[0];
    result.set(id,{
      ...ratings.get(id),
      ...(contact?{contact}:{}),
      ...(profileCover||fallback?{coverUrl:profileCover||fallback,coverSource:profileCover?"profile":count?.officeCover?"office":"property"}:{}),
      ...(profileCover&&fallback?{coverFallbackUrl:fallback}:{}),
      ...(whatsapp&&/^\+[1-9]\d{6,14}$/.test(whatsapp)?{whatsappHref:"https://wa.me/"+whatsapp.slice(1)}:{}),
      ...(agencyName?.trim()?{agencyName:agencyName.trim()}:{}),
      ...(yearsExperience!=null?{yearsExperience}:{}),
      locations:[...new Set([...locations,...(count?.localities??[]),...(count?.cities??[])])].slice(0,3),propertyCount:count?.total??0,saleCount:count?.sale??0,rentCount:count?.rent??0,
    });
  }));
  return result;
}
