import type { Prisma } from "@prisma/client";
import {
  normalizeContactPhone,
  businessSpecialisationLabels,
} from "@the-property-pillar/contracts";
import { publicBusinessProfiles } from "../profiles/public.js";
import { workspacePrisma } from "./db.js";
import {reviewableAdvertiserRoles,successfulInquiryStatuses} from "./advertiser-ratings.js";
import {publicDealerWhere} from "./dealer-visibility.js";
import {publicBuilderWhere} from "./builder-visibility.js";

type Contact = { phone?: string; whatsapp?: string };
type ListingFields = {
  id: string;
  city: string | null;
  locality: string | null;
  intent: string | null;
  contactPhone: unknown;
  whatsappPhone: unknown;
  shareContactWithEnquirers: unknown;
  contacts: unknown;
  office: {address?:string; registered?:boolean; mapUrl?:string; embed?:string; coordinates?:number[]; website?:string; email?:string; images?:{url:string;source?:string}[]} | null;
  cover: string | null;
  media?:unknown;
  title: string;
};
const phone = (v: unknown) =>
  typeof v === "string" ? normalizeContactPhone(v) || undefined : undefined;
const international = (v: unknown) => {
  const n = phone(v);
  return n && /^\+[1-9]\d{6,14}$/.test(n) ? n : undefined;
};

function sourcedBusinessContact(ownerId: string, contacts: unknown): Contact {
  if (!Array.isArray(contacts)) return {};
  // The import records contacts for several businesses on the same listing. Match the actual publisher.
  const match = contacts.find(
    (entry) =>
      entry &&
      typeof entry.profileId === "string" &&
      "seed-account-" + entry.profileId === ownerId &&
      Array.isArray(entry.evidence) &&
      entry.evidence.length,
  );
  return {
    phone: phone(match?.phone) ?? phone(match?.mobileNumber),
    whatsapp: international(match?.whatsappPhone),
  };
}

export function listingContactChannels(
  ownerId: string,
  data: {
    contactPhone?: unknown;
    whatsappPhone?: unknown;
    shareContactWithEnquirers?: unknown;
  },
  contacts: unknown,
  enquired: boolean,
): Contact {
  if (data.shareContactWithEnquirers === false) return {};
  const sourced = sourcedBusinessContact(ownerId, contacts);
  const shared = enquired && data.shareContactWithEnquirers === true;
  return {
    phone: sourced.phone || (shared ? phone(data.contactPhone) : undefined),
    whatsapp:
      sourced.whatsapp ||
      (shared ? international(data.whatsappPhone) : undefined),
  };
}

export async function sharedBusinessContact(
  tenantId: string,
  ownerId: string,
  db: Prisma.TransactionClient = workspacePrisma,
): Promise<Contact> {
  const dealer = await db.workspaceItem.findFirst({
    where: {
      tenantId,
      ownerId,
      collection: "DEALER_PROFILES",
      status: "VERIFIED",
      publicAt: { not: null },
      data: { path: ["publicContactConsent"], equals: true },
    },
    orderBy: { publicAt: "desc" },
    select: { data: true },
  });
  const data = dealer?.data;
  const profile=await db.domainProfile.findFirst({where:{userId:ownerId,role:{in:["DEALER","BUILDER"]},verification:{not:"SUSPENDED"},user:{tenantId,status:"ACTIVE"}},
    select:{user:{select:{phone:true}},builderProfile:{select:{contactPhone:true,whatsapp:true}},dealerProfile:{select:{whatsapp:true}}}});
  const savedPhone=phone(profile?.builderProfile?.contactPhone)||phone(profile?.user.phone);
  const savedWhatsapp=international(profile?.dealerProfile?.whatsapp||profile?.builderProfile?.whatsapp);
  if (!data || Array.isArray(data) || typeof data !== "object") return {phone:savedPhone,whatsapp:savedWhatsapp};
  return {
    phone: phone(data.phone)||savedPhone,
    whatsapp: international(data.whatsappPhone)||savedWhatsapp,
  };
}

export async function listingProfile(tenantId: string, ownerId: string) {
  const owner = await workspacePrisma.user.findFirst({
    where: {
      tenantId,
      id: ownerId,
      status: "ACTIVE",
      NOT: [
        {role: "DEALER", domainProfiles: {some: {role: "DEALER", verification: {in: ["SUSPENDED", "REJECTED"]}}}},
        {role: "BUILDER", domainProfiles: {some: {role: "BUILDER", verification: {in: ["SUSPENDED", "REJECTED"]}}}},
        {role: "DEALER", ownedItems: {some: {tenantId, collection: "DEALER_PROFILES", status: {in: ["SUSPENDED", "REJECTED", "ARCHIVED"]}}}},
      ],
      OR:[{ownedItems: {
        some: {
          tenantId,
          collection: "PROPERTIES",
          status: "PUBLISHED",
          publicAt: { not: null },
        },
      }},{role:{in:reviewableAdvertiserRoles},targetedItems:{some:{tenantId,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES"]},status:{in:successfulInquiryStatuses}}}}, publicDealerWhere(tenantId), publicBuilderWhere(tenantId)],
    },
    select: {
      fullName: true,
      role: true,
      profileLogoUrl: true,
      featuredAt:true,
      aboutMe: true,
      createdAt: true,
    },
  });
  if (!owner) return null;
  const [rows, businesses, businessContact, profileLinks] = await Promise.all([
    workspacePrisma.$queryRaw<ListingFields[]>`
      SELECT id, title, data->'mediaUrls'->>0 AS cover, data->'mediaUrls' AS media, data->>'city' AS city, data->>'locality' AS locality, data->>'listingIntent' AS intent,
        data->'contactPhone' AS "contactPhone", data->'whatsappPhone' AS "whatsappPhone", data->'shareContactWithEnquirers' AS "shareContactWithEnquirers",
        data#>'{sourceListing,relatedBusinessContacts}' AS contacts, data#>'{sourceListing,publisherOffice}' AS office
      FROM "WorkspaceItem" WHERE "tenantId" = ${tenantId} AND "ownerId" = ${ownerId}
        AND collection = 'PROPERTIES' AND status = 'PUBLISHED' AND "publicAt" IS NOT NULL
      ORDER BY "publicAt" DESC, id DESC`,
    publicBusinessProfiles(
      tenantId,
      owner.role === "BUILDER" ? "builderProjects" : "dealerProfiles",
      [ownerId],
    ),
    sharedBusinessContact(tenantId, ownerId),
    workspacePrisma.domainProfile.findFirst({where:{userId:ownerId,role:owner.role,verification:{not:"SUSPENDED"},user:{tenantId}},select:{
      id:true,googleMapsUrl:true,verification:true,
      choices:{where:{field:{in:["country","state","city","countries","states","cities","citiesServed"]}},select:{field:true,master:{select:{name:true}}}},
      files:{where:{field:"cover",visibility:"PUBLIC"},orderBy:{createdAt:"desc"},take:1,select:{id:true}},
      dealerProfile:{select:{agencyName:true,about:true,whatsapp:true,website:true,localityText:true,postalCode:true,address:true,latitude:true,longitude:true,locationsServed:true,specializations:true,
        establishedYear:true,establishedMonth:true,yearsExperience:true,reraRegistered:true,reraNumber:true,reraAuthority:true,issueDate:true,expiryDate:true,facebookUrl:true,instagramUrl:true,linkedinUrl:true,youtubeUrl:true}},
      builderProfile:{select:{brandName:true,legalName:true,about:true,whatsapp:true,website:true,contactEmail:true,localityText:true,postalCode:true,address:true,latitude:true,longitude:true,specializations:true,
        establishedYear:true,completedProjects:true,ongoingProjects:true,companyReference:true,reraRegistered:true,reraNumber:true,reraAuthority:true,issueDate:true,expiryDate:true,facebookUrl:true,instagramUrl:true,linkedinUrl:true,youtubeUrl:true}},
    }}),
  ]);
  const first = rows[0];
  const choices = rows.map((row) => {
    const channels = listingContactChannels(ownerId, row, row.contacts, true);
    const direct = listingContactChannels(ownerId, row, row.contacts, false);
    return {
      id: row.id,
      masked: (businessContact.phone || channels.phone)?.replace(/\d(?=\d{3})/g,"*"),
      phone: Boolean(businessContact.phone || channels.phone),
      whatsapp: Boolean(businessContact.whatsapp || channels.whatsapp),
      phoneEnquiry: Boolean(
        channels.phone && !businessContact.phone && !direct.phone,
      ),
      whatsappEnquiry: Boolean(
        channels.whatsapp && !businessContact.whatsapp && !direct.whatsapp,
      ),
    };
  });
  const contact =
    choices.find((c) => c.phone && c.whatsapp) ??
    choices.find((c) => c.phone || c.whatsapp) ??
    choices[0]??{id:"",masked:undefined,phone:false,whatsapp:false,phoneEnquiry:false,whatsappEnquiry:false};
  const business = businesses.get(ownerId);
  const dealer=profileLinks?.dealerProfile,builder=profileLinks?.builderProfile,details=dealer||builder;
  const sourceOffice=rows.map(row=>row.office).find(office=>office?.address||office?.mapUrl||office?.images?.length)||first?.office;
  const publicWhatsapp=international(profileLinks?.dealerProfile?.whatsapp||profileLinks?.builderProfile?.whatsapp)||international(business?.whatsapp)||businessContact.whatsapp||rows.map(row=>listingContactChannels(ownerId,row,row.contacts,false).whatsapp).find(Boolean);
  const unique = (values: (string | null)[]) => [
    ...new Set(values.filter((v): v is string => Boolean(v?.trim()))),
  ];
  const address=details?.address||[details?.localityText,...["city","state","country"].flatMap(field=>profileLinks?.choices.filter(c=>c.field===field).map(c=>c.master.name)??[]),details?.postalCode].filter(Boolean).join(", ");
  const savedOffice = {
    ...(profileLinks?.googleMapsUrl?{mapUrl:profileLinks.googleMapsUrl}:{}),
    ...(address?{address,registered:true}:{}),
    ...(details?.latitude!=null&&details.longitude!=null?{coordinates:[details.latitude,details.longitude]}:{}),
  };
  const coverImage=profileLinks?.files[0] ? [{url:"/api/v1/profiles/files/"+profileLinks.files[0].id}] : [];
  const served=Array.isArray(profileLinks?.dealerProfile?.locationsServed)
    ? profileLinks.dealerProfile.locationsServed.flatMap(entry=>entry&&typeof entry==="object"&&!Array.isArray(entry)&&typeof entry.value==="string"&&typeof entry.kind==="string"?[{kind:entry.kind,value:entry.value}]:[]) : [];
  return {
    verified: Boolean(business),
    featured:Boolean(owner.featuredAt),
    name: dealer?.agencyName||builder?.brandName||business?.name || owner.fullName,
    representative: owner.fullName,
    cover:coverImage[0]?.url,
    role: owner.role,
    logo: owner.profileLogoUrl,
    about: details?.about||business?.about || owner.aboutMe,
    aboutMe:owner.aboutMe,
    website: details?.website||business?.website || sourceOffice?.website,
    whatsappUrl:publicWhatsapp?"https://wa.me/"+publicWhatsapp.replace(/\D/g,""):undefined,
    office: {...sourceOffice,...business?.office,...savedOffice,
      images:[...new Map([...coverImage,...(business?.office?.images??[]),...rows.flatMap(row=>row.office?.images??[])].map(image=>[image.url,image])).values()]},
    businessEmail: builder?.contactEmail||sourceOffice?.email,
    gallery: [...new Map(rows.flatMap(row=>(Array.isArray(row.media)?row.media:[row.cover]).flatMap(url=>typeof url==="string"&&url&&!/\.(mp4|mov|webm)(?:[?#]|$)/i.test(url)?[{url,title:row.title}]:[])).map(photo=>[photo.url,photo])).values()],
    memberSince: owner.createdAt,
    cities: unique([...rows.map((r) => r.city),...served.filter(entry=>entry.kind!=="locality").map(entry=>entry.value),...(profileLinks?.choices.filter(c=>["cities","citiesServed"].includes(c.field)).map(c=>c.master.name)??[])]),
    localities: unique([...rows.map((r) => r.locality),...served.filter(entry=>entry.kind==="locality").map(entry=>entry.value)]),
    markets:unique(profileLinks?.choices.filter(c=>["countries","states"].includes(c.field)).map(c=>c.master.name)??[]),
    specializations: owner.role === "DEALER" || owner.role === "BUILDER" ? businessSpecialisationLabels(owner.role, details?.specializations??business?.specializations??[]) : details?.specializations??business?.specializations??[],
    builderProfileId:builder?profileLinks?.id:undefined,
    establishedYear:details?.establishedYear,
    establishedMonth:dealer?.establishedMonth,
    yearsExperience:dealer?.yearsExperience??(details?.establishedYear?Math.max(0,new Date().getUTCFullYear()-details.establishedYear):undefined),
    legalName:builder?.legalName,
    completedProjects:builder?.completedProjects,
    ongoingProjects:builder?.ongoingProjects,
    companyRegistration:builder?.companyReference,
    registration:details?.reraRegistered||details?.reraNumber?{number:details.reraNumber,authority:details.reraAuthority,issued:details.issueDate,expires:details.expiryDate}:undefined,
    social:details?{facebook:details.facebookUrl,instagram:details.instagramUrl,linkedin:details.linkedinUrl,youtube:details.youtubeUrl}:undefined,
    total: rows.length,
    sale: rows.filter((r) => r.intent === "SALE").length,
    rent: rows.filter((r) => r.intent === "RENT" || r.intent === "LEASE")
      .length,
    contact,
  };
}
