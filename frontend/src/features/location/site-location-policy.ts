import type { GpsPolicy } from "@/features/skilled-services/gps";

export const siteAddressAccuracy = 50;
export const siteDiscoveryAccuracy = 1000;
// Discovery/partial address drafts may be approximate; a confirmed address pin cannot.
export const siteGpsPolicy: GpsPolicy = {
  enableHighAccuracy: false,
  allowApproximate: true,
  gpsTimeoutMs: 8000,
  gpsTargetAccuracy: 50,
  gpsMaxAccuracy: siteDiscoveryAccuracy,
  gpsMaxAge: 10000,
};
export const siteLocationCacheVersion = 2;
const finitePoint = (place: { latitude?: number; longitude?: number }) =>
  typeof place.latitude === "number" &&
  Number.isFinite(place.latitude) &&
  Math.abs(place.latitude) <= 90 &&
  typeof place.longitude === "number" &&
  Number.isFinite(place.longitude) &&
  Math.abs(place.longitude) <= 180;
export function reusableSiteGps(
  place: {
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    deviceAt?: number;
  },
  version: unknown,
  now = Date.now(),
) {
  return (
    version === siteLocationCacheVersion &&
    finitePoint(place) &&
    typeof place.accuracy === "number" &&
    Number.isFinite(place.accuracy) &&
    place.accuracy > 0 &&
    place.accuracy <= siteDiscoveryAccuracy &&
    typeof place.deviceAt === "number" &&
    now - place.deviceAt >= -1000 &&
    now - place.deviceAt <= 60000
  );
}
export function canAutoSaveSiteAddress(point: {
  latitude: number;
  longitude: number;
  accuracy: number;
}) {
  return (
    finitePoint(point) &&
    Number.isFinite(point.accuracy) &&
    point.accuracy > 0 &&
    point.accuracy <= siteAddressAccuracy
  );
}
