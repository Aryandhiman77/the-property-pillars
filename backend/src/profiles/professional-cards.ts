import { prisma } from "../database/prisma.js";
import type { ProfessionalProfile } from "@prisma/client";
import {
  findDeliveryCities,
  getDeliveryCityCentre,
} from "../locations/delivery-cities.js";

type Point = { latitude: number; longitude: number };
type ProfessionalSource = {
  verification: string;
  user: {
    fullName: string;
    profileLogoUrl: string | null;
    phone: string | null;
  };
  professionalProfile: Pick<
    ProfessionalProfile,
    | "practiceName"
    | "designation"
    | "serviceFocus"
    | "about"
    | "yearsExperience"
    | "reraRegistered"
    | "reraNumber"
    | "latitude"
    | "longitude"
    | "localityText"
  > | null;
  choices: {
    field: string;
    master: { id: string; name: string; code: string };
  }[];
};
export function professionalDistanceKm(
  origin: Point | undefined,
  target: Point | undefined,
) {
  if (
    !origin ||
    !target ||
    ![
      origin.latitude,
      origin.longitude,
      target.latitude,
      target.longitude,
    ].every(Number.isFinite)
  )
    return undefined;
  const rad = (n: number) => (n * Math.PI) / 180;
  const a =
    Math.sin(rad(target.latitude - origin.latitude) / 2) ** 2 +
    Math.cos(rad(origin.latitude)) *
      Math.cos(rad(target.latitude)) *
      Math.sin(rad(target.longitude - origin.longitude) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a))) * 10) / 10;
}

export async function professionalCards(
  tenantId: string,
  ownerIds: string[],
  origin?: Point,
) {
  const profiles = ownerIds.length
    ? await prisma.domainProfile.findMany({
        where: {
          role: "PROFESSIONAL",
          verification: { not: "SUSPENDED" },
          userId: { in: ownerIds },
          user: { tenantId, role: "PROFESSIONAL", status: "ACTIVE" },
        },
        select: {
          userId: true,
          verification: true,
          user: {
            select: { fullName: true, profileLogoUrl: true, phone: true },
          },
          professionalProfile: true,
          choices: {
            select: {
              field: true,
              master: { select: { id: true, name: true, code: true } },
            },
          },
        },
      })
    : [];
  return new Map(
    profiles.map((profile) => [
      profile.userId,
      professionalCardData(profile, origin),
    ]),
  );
}
export function professionalCardData(
  profile: ProfessionalSource,
  origin?: Point,
) {
  const details = profile.professionalProfile;
  const choice = (field: string) =>
    profile.choices.find((c) => c.field === field)?.master;
  const city = choice("citiesServed"),
    country = choice("country"),
    state = choice("state");
  const centre = city
    ? (getDeliveryCityCentre(city.id) ??
      (() => {
        const matches = findDeliveryCities(
          city.name,
          country?.code,
          state?.name,
        ).filter((c) => c.name.toLowerCase() === city.name.toLowerCase());
        return matches.length === 1
          ? getDeliveryCityCentre(matches[0]!.id)
          : undefined;
      })())
    : undefined;
  const point =
    details?.latitude != null && details.longitude != null
      ? { latitude: details.latitude, longitude: details.longitude }
      : centre;
  return {
    personName: profile.user.fullName,
    practiceName: details?.practiceName,
    designation: details?.designation,
    profileLogoUrl: profile.user.profileLogoUrl,
    serviceType: choice("category")?.name,
    serviceFocus: details?.serviceFocus,
    professionalAbout: details?.about,
    yearsExperience: details?.yearsExperience,
    locality: details?.localityText,
    city: city?.name,
    state: state?.name,
    countryCode: country?.code,
    reraNumber:
      details?.reraRegistered === false
        ? null
        : (details?.reraNumber ?? undefined),
    verified: profile.verification === "VERIFIED",
    hasPhone:
      profile.verification === "VERIFIED" && Boolean(profile.user.phone),
    contactPhoneMasked:
      profile.verification === "VERIFIED"
        ? profile.user.phone?.replace(/\d(?=\d{0,4}$)/g, "X")
        : undefined,
    approximateDistanceKm: professionalDistanceKm(origin, point),
  };
}
