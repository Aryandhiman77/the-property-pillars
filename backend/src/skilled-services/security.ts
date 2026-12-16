import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import type { SkilledWorkerService } from "@prisma/client";
import { skilledServiceCustomerRoles } from "@the-property-pillar/contracts";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
export const activeStatuses = ["ACCEPTED", "EN_ROUTE", "ARRIVED"];
export const unresolvedStatuses = ["PENDING", ...activeStatuses];
export const isCustomerRole = (role: string) =>
  skilledServiceCustomerRoles.some((value) => value === role);
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export function otpSecret() {
  if (!env.SERVICE_OTP_SECRET)
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Secure service completion is not configured yet.",
    );
  return env.SERVICE_OTP_SECRET;
}
type OtpOwner = Pick<
  SkilledWorkerService,
  "id" | "requesterId" | "workerId"
> & { otpNonce?: string | null };
function bound(s: OtpOwner, nonce: string) {
  return `${s.id}:${s.requesterId}:${s.workerId}:${nonce}`;
}
export function otpCode(s: OtpOwner, nonce: string) {
  return (
    createHmac("sha256", otpSecret())
      .update("service-code:" + bound(s, nonce))
      .digest()
      .readUInt32BE(0) % 1_000_000
  )
    .toString()
    .padStart(6, "0");
}
export function otpDigest(s: OtpOwner, nonce: string, code: string) {
  return createHmac("sha256", otpSecret())
    .update("service-verify:" + bound(s, nonce) + ":" + code)
    .digest("hex");
}
export function issueOtp(s: OtpOwner) {
  let otpNonce: string;
  do {
    otpNonce = randomBytes(32).toString("hex");
  } while (s.otpNonce && otpCode(s, otpNonce) === otpCode(s, s.otpNonce));
  return {
    otpNonce,
    otpDigest: otpDigest(s, otpNonce, otpCode(s, otpNonce)),
    otpExpiresAt: new Date(
      Date.now() + env.SKILLED_WORKER_OTP_EXPIRY_SECONDS * 1000,
    ),
    otpIssuedAt: new Date(),
    otpAttempts: 0,
    otpLockedUntil: null,
    otpUsedAt: null,
  };
}
export function matchesOtp(s: SkilledWorkerService, code: string) {
  if (!s.otpNonce || !s.otpDigest) return false;
  return timingSafeEqual(
    Buffer.from(s.otpDigest, "hex"),
    Buffer.from(otpDigest(s, s.otpNonce, code), "hex"),
  );
}
export const fixSchema = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().min(0).max(100),
    speed: z.number().min(0).max(80).nullable().default(null),
    heading: z.number().min(0).max(360).nullable().default(null),
    deviceAt: z.number().int().positive(),
    sequence: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();
// Live positions may be approximate; destination/private-address checks retain
// their own stricter accuracy policy. Preserve the reported uncertainty.
export const trackingFixSchema = fixSchema.extend({
  accuracy: z.number().finite().positive(),
});
export type Fix = z.infer<typeof fixSchema>;
export function validateFix(fix: Fix) {
  if (Math.abs(Date.now() - fix.deviceAt) > 30000)
    throw new ApiError(
      422,
      "GPS_STALE",
      "Obtain a fresh, accurate GPS fix before sharing.",
    );
}
export function metres(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) {
  const rad = Math.PI / 180,
    dlat = (b.latitude - a.latitude) * rad,
    dlon = (b.longitude - a.longitude) * rad;
  return (
    6371000 *
    2 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(dlat / 2) ** 2 +
            Math.cos(a.latitude * rad) *
              Math.cos(b.latitude * rad) *
              Math.sin(dlon / 2) ** 2,
        ),
      ),
    )
  );
}
