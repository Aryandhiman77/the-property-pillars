import { apiRequest } from "@/lib/api/client";
import type { ServiceFix } from "./gps";
export type BuyerLocation = {
  latitude: number;
  longitude: number;
  accuracy: number;
  address?: string;
  city?: string;
  locality?: string;
  receivedAt: number;
};
export async function saveBuyerDeviceLocation(
  fix: ServiceFix,
  signal?: AbortSignal,
  previous?: BuyerLocation,
) {
  previous ??=
    (await apiRequest<BuyerLocation | undefined>(
      "/skilled-worker-services/private-location",
      { signal },
    )) ?? undefined;
  const city = await apiRequest<{
    name: string;
    region: string;
    countryCode: string;
  } | null>(
    "/locations/nearest?" +
      new URLSearchParams({
        latitude: String(fix.latitude),
        longitude: String(fix.longitude),
      }),
    { signal },
  );
  if (!city)
    throw new Error(
      "Your pin was found, but its city could not be resolved. Retry your location.",
    );
  const nearby =
    previous &&
    Math.hypot(
      (previous.latitude - fix.latitude) * 111000,
      (previous.longitude - fix.longitude) *
        111000 *
        Math.cos((fix.latitude * Math.PI) / 180),
    ) <= 200;
  const next = {
    ...fix,
    address:
      nearby && previous?.address
        ? previous.address
        : [city.name, city.region, city.countryCode].filter(Boolean).join(", "),
    city: city.name,
    locality: nearby && previous?.locality ? previous.locality : city.name,
    receivedAt: Date.now(),
  };
  await apiRequest("/skilled-worker-services/private-location", {
    method: "PUT",
    signal,
    body: {
      ...fix,
      consent: true,
      address: next.address,
      city: next.city,
      locality: next.locality,
    },
  });
  return next;
}
