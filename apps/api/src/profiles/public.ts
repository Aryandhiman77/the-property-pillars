import { prisma } from "../database/prisma.js";
import type { UserRole } from "@prisma/client";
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
      office?: {address:string|null; mapUrl?:string; coordinates?:number[]; registered:boolean;images?:{url:string;source?:string}[]};
    }
  >();
  const role = publicRoles[collection];
  if (!role || !ownerIds.length) return result;
  const rows = await prisma.domainProfile.findMany({
    where: {
      role,
      verification: "VERIFIED",
      userId: { in: ownerIds },
      user: { tenantId, role, status: "ACTIVE" },
    },
    select: {
      userId: true,
      user:{select:{profileLogoUrl:true,phone:true,aboutMe:true}},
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
      workerProfile: { select: { yearsExperience: true } },
      vendorProfile: {
        select: { businessName: true, about: true, website: true },
      },
    },
  });
  for (const r of rows) {
    const office = r.dealerProfile || r.builderProfile;
    result.set(r.userId, {
      hasPhone:Boolean(r.user.phone),
      whatsapp:r.dealerProfile?.whatsapp||r.builderProfile?.whatsapp||null,
      name:
        r.dealerProfile?.agencyName ??
        r.builderProfile?.brandName ??
        r.professionalProfile?.practiceName ??
        r.vendorProfile?.businessName ??
        null,
      about:
        r.dealerProfile?.about ??
        r.builderProfile?.about ??
        r.professionalProfile?.about ??
        (r.vendorProfile ? r.user.aboutMe ?? r.vendorProfile.about : undefined) ??
        null,
      specializations:
        r.dealerProfile?.specializations ??
        r.builderProfile?.specializations ??
        [],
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
      ...(office?.address || r.googleMapsUrl ? {office:{address:office?.address??null,mapUrl:r.googleMapsUrl||undefined, registered:Boolean(r.builderProfile),
        ...(office?.latitude != null && office?.longitude != null ? {coordinates:[office.latitude,office.longitude]} : {})}} : {}),
      categories: r.choices.map((c) => c.master.name),
      logo: r.user.profileLogoUrl,
    });
  }
  return result;
}
