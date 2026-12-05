import type {Prisma,WorkspaceCollection} from "@prisma/client";
import {normalizeContactPhone} from "@the-property-pillar/contracts";
import {workspacePrisma as db} from "./db.js";
import {successfulInquiryStatuses} from "./advertiser-ratings.js";

const directories={PROFESSIONAL:{directory:"professionals",collection:"SERVICE_PROFILES",statuses:["PUBLISHED"]},VENDOR:{directory:"materials",collection:"MATERIAL_PRODUCTS",statuses:["PUBLISHED","OUT_OF_STOCK"]},BLUE_COLLAR_WORKER:{directory:"workers",collection:"WORKER_PROFILES",statuses:["AVAILABLE","BUSY"]}} as const;
const strings=(value:unknown)=>Array.isArray(value)?value.filter((v):v is string=>typeof v==="string"&&Boolean(v.trim())):[];
const text=(value:unknown)=>typeof value==="string"&&value.trim()?value.trim():undefined;

export async function serviceAdvertiserProfile(tenantId:string,id:string){
  const user=await db.user.findFirst({where:{id,tenantId,status:"ACTIVE",role:{in:["PROFESSIONAL","VENDOR","BLUE_COLLAR_WORKER"]}},select:{id:true,role:true,fullName:true,profileLogoUrl:true,aboutMe:true,createdAt:true,featuredAt:true,phone:true,domainProfiles:{where:{verification:{not:"SUSPENDED"}},select:{role:true,verification:true,googleMapsUrl:true,professionalProfile:{select:{practiceName:true,about:true,website:true,whatsapp:true,yearsExperience:true,facebookUrl:true,instagramUrl:true,linkedinUrl:true,youtubeUrl:true}},vendorProfile:{select:{businessName:true,about:true,website:true,whatsapp:true,address:true,establishedYear:true,localityText:true,otherCategories:true,otherBrands:true}},workerProfile:{select:{whatsapp:true,yearsExperience:true}},choices:{select:{field:true,master:{select:{name:true}}}},files:{where:{field:"cover",visibility:"PUBLIC"},orderBy:{createdAt:"desc"},take:1,select:{id:true}}}}}});
  if(!user)return null;
  const config=directories[user.role as keyof typeof directories];
  const rows=await db.workspaceItem.findMany({where:{tenantId,ownerId:id,collection:config.collection as WorkspaceCollection,status:{in:[...config.statuses]},publicAt:{not:null}},orderBy:[{publicAt:"desc"},{id:"desc"}],select:{id:true,title:true,data:true}});
  if(!rows.length&&!await db.workspaceItem.count({where:{tenantId,targetUserId:id,collection:{in:["PROPERTY_INQUIRIES","SERVICE_INQUIRIES"]},status:{in:successfulInquiryStatuses}}}))return null;
  const profile=user.domainProfiles.find(p=>p.role===user.role),professional=profile?.professionalProfile,vendor=profile?.vendorProfile,worker=profile?.workerProfile;
  const choices=profile?.choices??[],unique=(values:string[])=>[...new Set(values)];
  const data=rows.map(row=>({...row,data:row.data as Prisma.JsonObject}));
  const contacts=data.map(row=>{
    const permitted=row.data.publicContactConsent===true||profile?.verification==="VERIFIED"&&row.data.publicContactConsent!==false;
    const phone=permitted?normalizeContactPhone(text(row.data.phone)||text(row.data.contactPhone)||user.phone||""):undefined;
    const whatsapp=permitted?normalizeContactPhone(professional?.whatsapp||vendor?.whatsapp||worker?.whatsapp||text(row.data.whatsappPhone)||""):undefined;
    return {id:row.id,kind:config.directory,phone:Boolean(phone),masked:phone?.replace(/\d(?=\d{3})/g,"*"),whatsapp:Boolean(whatsapp),phoneEnquiry:false,whatsappEnquiry:false,whatsappUrl:whatsapp?"https://wa.me/"+whatsapp.replace(/\D/g,""):undefined};
  });
  const contact=contacts.find(c=>c.phone)||contacts[0]||{id:"",kind:config.directory,phone:false,masked:undefined,whatsapp:false,phoneEnquiry:false,whatsappEnquiry:false,whatsappUrl:undefined};
  const cities=unique([...choices.filter(c=>["city","cities","citiesServed"].includes(c.field)).map(c=>c.master.name),...data.flatMap(row=>[text(row.data.city),...strings(row.data.serviceAreas),...strings(row.data.deliveryCities)].filter((v):v is string=>Boolean(v)))]);
  const gallery=data.flatMap(row=>[...strings(row.data.mediaUrls),...strings(row.data.portfolioUrls)].filter(url=>! /\.(mp4|mov|webm)(?:[?#]|$)/i.test(url)).map(url=>({url,title:row.title})));
  return {name:professional?.practiceName||vendor?.businessName||user.fullName,representative:user.fullName,role:user.role,directory:config.directory,verified:profile?.verification==="VERIFIED",featured:Boolean(user.featuredAt),logo:user.profileLogoUrl,cover:profile?.files[0]?"/api/v1/profiles/files/"+profile.files[0].id:undefined,about:vendor?(user.aboutMe??vendor.about):professional?.about||user.aboutMe,aboutMe:user.aboutMe,website:professional?.website||vendor?.website,whatsappUrl:contact.whatsappUrl,
    office:profile?.googleMapsUrl||vendor?.address||profile?.files.length?{registered:Boolean(vendor?.address),address:vendor?.address,mapUrl:profile?.googleMapsUrl,images:profile?.files.map(file=>({url:"/api/v1/profiles/files/"+file.id}))??[]}:undefined,
    gallery:[...new Map(gallery.map(photo=>[photo.url,photo])).values()],memberSince:user.createdAt,cities,localities:unique([...(vendor?.localityText?[vendor.localityText]:[]),...data.flatMap(row=>text(row.data.locality)?[text(row.data.locality)!]:[])]),markets:unique(choices.filter(c=>["country","state","countries","states"].includes(c.field)).map(c=>c.master.name)),specializations:unique([...choices.filter(c=>["trade","category","categories","specializations"].includes(c.field)).map(c=>c.master.name),...(vendor?.otherCategories?.split(",").map(value=>value.trim()).filter(Boolean)??[])]),brands:unique([...choices.filter(c=>c.field==="brands").map(c=>c.master.name),...(vendor?.otherBrands?.split(",").map(value=>value.trim()).filter(Boolean)??[])]),yearsExperience:professional?.yearsExperience??worker?.yearsExperience,establishedYear:vendor?.establishedYear,
    social:professional?{facebook:professional.facebookUrl,instagram:professional.instagramUrl,linkedin:professional.linkedinUrl,youtube:professional.youtubeUrl}:undefined,total:rows.length,sale:0,rent:0,contact};
}
