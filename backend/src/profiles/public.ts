import { prisma } from "../database/prisma.js";
import {businessSpecialisationLabels} from "@the-property-pillar/contracts";
import type { UserRole } from "@prisma/client";
import {advertiserRatings} from '../workspace/advertiser-ratings.js';
const publicRoles: Record<string, UserRole> = {
  dealerProfiles: "DEALER",
  serviceProfiles: "PROFESSIONAL",
  workerProfiles: "BLUE_COLLAR_WORKER",
  builderProjects: "BUILDER",
  materialProducts: "VENDOR",
};
export async function publicBusinessProfiles(
  tenantId: string,
  collection: string,
  ownerIds: string[],
) {
  const result = new Map<
    string,
    {
      name: string | null;
      about: string | null;
      categories: string[];
      specializations: string[];
      logo: string | null;
      yearsExperience: number | null;
      website: string | null;
      whatsapp:string|null;
      hasPhone:boolean;
      verified:boolean;
      workerAvailability?:{travel:boolean;busy:boolean;availability:string|null;availableFrom:string|null;rating:number|null;reviewCount:number};
      office?: {address:string|null; mapUrl?:string; coordinates?:number[]; registered:boolean;images?:{url:string;source?:string}[]};
    }
  >();
  const role = publicRoles[collection];
  if (!role || !ownerIds.length) return result;
  const rows = await prisma.domainProfile.findMany({
    where: {
      role,
      ...(role==='BLUE_COLLAR_WORKER'?{verification:{not:'SUSPENDED' as const},OR:[{verification:'VERIFIED' as const},{workerProfile:{listingContentHash:{not:null}}}]}:{verification:'VERIFIED' as const}),
      userId: { in: ownerIds },
      user: { tenantId, role, status: "ACTIVE" },
    },
    select: {
      userId: true,
      verification:true,
      user:{select:{fullName:true,profileLogoUrl:true,phone:true,aboutMe:true}},
      googleMapsUrl:true,
      choices: {
        where: {
          field: {
            in: [
              "trade",
              "category",
              "categories",
              "citiesServed",
              "cities",
              "specializations",
            ],
          },
        },
        select: { master: { select: { name: true } } },
      },
      files: {
        where: { field: "logo", visibility: "PUBLIC" },
        take: 1,
        orderBy: { createdAt: "desc" },
        select: { id: true },
      },
      dealerProfile: {
        select: {
          agencyName: true,
          whatsapp:true,
          address:true, latitude:true, longitude:true,
          about: true,
          specializations: true,
          website: true,
          yearsExperience: true,
        },
      },
      builderProfile: {
        select: {
          brandName: true,
          whatsapp:true,
          address:true, latitude:true, longitude:true,
          about: true,
          specializations: true,
          website: true,
        },
      },
      professionalProfile: {
        select: {
          practiceName: true,
          about: true,
          website: true,
          yearsExperience: true,
        },
      },
      workerProfile: { select: { yearsExperience: true,whatsapp:true,latitude:true,longitude:true,localityText:true,travel:true,availability:true,availabilityPreference:true,availableFrom:true } },
      vendorProfile: {
        select: { businessName: true, about: true, website: true },
      },
    },
  });
  const activeWorkers=role==='BLUE_COLLAR_WORKER'?new Set((await prisma.skilledWorkerService.findMany({where:{tenantId,workerId:{in:ownerIds},status:{in:['ACCEPTED','EN_ROUTE','ARRIVED']}},select:{workerId:true},distinct:['workerId']})).map(row=>row.workerId)):new Set<string>();
  const ratings=role==='BLUE_COLLAR_WORKER'?await advertiserRatings(tenantId,ownerIds):new Map<string,{rating:number;reviewCount:number}>();
  for (const r of rows) {
    const office = r.dealerProfile || r.builderProfile;
    result.set(r.userId, {
      hasPhone:Boolean(r.user.phone),
      verified:r.verification==='VERIFIED',
      ...(r.workerProfile?{workerAvailability:{travel:r.workerProfile.travel===true,busy:activeWorkers.has(r.userId)||r.workerProfile.availabilityPreference==='Busy',availability:activeWorkers.has(r.userId)?'Busy':r.workerProfile.availabilityPreference||'Available Now',availableFrom:null,rating:ratings.get(r.userId)?.rating??null,reviewCount:ratings.get(r.userId)?.reviewCount??0}}:{}),
      whatsapp:r.dealerProfile?.whatsapp||r.builderProfile?.whatsapp||null,
      name:
        r.dealerProfile?.agencyName ??
        r.builderProfile?.brandName ??
        r.professionalProfile?.practiceName ??
        r.vendorProfile?.businessName ??
        (r.workerProfile?r.user.fullName:undefined)??null,
      about:
        r.dealerProfile?.about ??
        r.builderProfile?.about ??
        r.professionalProfile?.about ??
        (r.vendorProfile ? r.user.aboutMe ?? r.vendorProfile.about : undefined) ??
        (r.workerProfile?r.user.aboutMe:undefined)??null,
      specializations: role === "DEALER" || role === "BUILDER"
        ? businessSpecialisationLabels(role,r.dealerProfile?.specializations ?? r.builderProfile?.specializations ?? []) : [],
      yearsExperience:
        r.dealerProfile?.yearsExperience ??
        r.professionalProfile?.yearsExperience ??
        r.workerProfile?.yearsExperience ??
        null,
      website:
        r.dealerProfile?.website ??
        r.builderProfile?.website ??
        r.professionalProfile?.website ??
        r.vendorProfile?.website ??
        null,
      ...(!r.workerProfile&&(office?.address || r.googleMapsUrl) ? {office:{address:office?.address??null,mapUrl:r.googleMapsUrl||undefined, registered:Boolean(r.builderProfile),
        ...(office?.latitude != null && office?.longitude != null ? {coordinates:[office.latitude,office.longitude]} : {})}} : {}),
      categories: r.choices.map((c) => c.master.name),
      logo: r.user.profileLogoUrl,
    });
  }
  return result;
}
