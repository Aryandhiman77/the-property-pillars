import type { Prisma } from "@prisma/client";
import type { ServiceTrackingSnapshot } from "@the-property-pillar/contracts";

/** An explicitly selected starting pin is not a device GPS observation. */
export function selectedServiceOrigin(
  value: Prisma.JsonValue | null,
  trackingVersion = 1,
): ServiceTrackingSnapshot["selectedOrigin"] {
  if (trackingVersion !== 1) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const pin = value.trackingPin;
    if (!pin || typeof pin !== "object" || Array.isArray(pin) || pin.trackingVersion !== trackingVersion || pin.source !== "PIN") return;
    const {latitude, longitude, selectedAt} = pin;
    if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90 || typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || typeof selectedAt !== "string" || !Number.isFinite(Date.parse(selectedAt))) return;
    return {source:"PIN", latitude, longitude, selectedAt, address:"Worker-selected map pin"};
  }
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    (value.source !== "ADDRESS" && value.source !== "PIN")
  )
    return;
  const { latitude, longitude, address, selectedAt } = value;
  if (
    typeof latitude !== "number" ||
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== "number" ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    typeof address !== "string" ||
    typeof selectedAt !== "string" ||
    !Number.isFinite(Date.parse(selectedAt))
  )
    return;
  return { source: value.source, latitude, longitude, address, selectedAt };
}
