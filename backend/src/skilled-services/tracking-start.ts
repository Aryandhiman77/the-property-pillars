import type { Prisma } from "@prisma/client";
export function trackingStart(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const start = value.trackingStarted;
  if (
    !start ||
    typeof start !== "object" ||
    Array.isArray(start) ||
    typeof start.at !== "string" ||
    !Number.isFinite(Date.parse(start.at)) ||
    typeof start.authSessionId !== "string"
  )
    return;
  return {
    at: start.at,
    authSessionId: start.authSessionId,
    autoResume: start.autoResume === true,
  };
}
