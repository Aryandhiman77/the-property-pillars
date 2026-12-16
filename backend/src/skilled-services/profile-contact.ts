import { z } from "zod";
import { prisma as db } from "../database/prisma.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
import { fixSchema, metres } from "./security.js";
import { validateInitialLocation } from "./private-location.js";
import { createServiceSchema } from "./service.js";
import type { AuthSessionContext as Session } from "../types/auth.js";
import type { WorkerContactSource } from "@the-property-pillar/contracts";

export async function buyerProfileRequest(
  session: Session,
  workerId: string,
  key: string,
  source: WorkerContactSource,
  fix?: z.infer<typeof fixSchema>,
) {
  if (session.role !== "BUYER")
    throw new ApiError(
      403,
      "PROFILE_REQUEST_FORBIDDEN",
      "This action is available for buyer accounts.",
    );
  const user = await db.user.findFirstOrThrow({
    where: { id: session.userId, tenantId: session.tenantId },
    select: {
      fullName: true,
      phone: true,
      phoneVerifiedAt: true,
      privateLocation: true,
    },
  });
  const location = user.privateLocation as {
    latitude?: number;
    longitude?: number;
    address?: string;
    city?: string;
    locality?: string;
    expiresAt?: number;
    consentAt?: number;
  } | null;
  if (!user.phone || !user.phoneVerifiedAt)
    throw new ApiError(
      422,
      "PROFILE_PHONE_REQUIRED",
      "Verify your mobile number in your profile before sending a request.",
    );
  if (
    !location?.consentAt ||
    !location.expiresAt ||
    location.expiresAt <= Date.now() ||
    !location.address?.trim() ||
    !location.city?.trim() ||
    location.latitude == null ||
    location.longitude == null
  )
    throw new ApiError(
      422,
      "PROFILE_LOCATION_REQUIRED",
      "Save your current service location at the bottom of Step 1 in your profile before sending a request.",
    );
  if (fix) {
    validateInitialLocation(fix);
    if (metres(fix, location as { latitude: number; longitude: number }) > 200)
      throw new ApiError(
        422,
        "PROFILE_LOCATION_CHANGED",
        "Your current position is different from your saved service location. Update the location in your profile, then retry.",
      );
  }
  const worker = await db.workerProfile.findFirst({
    where: {
      profile: { userId: workerId, user: { tenantId: session.tenantId } },
    },
    select: {
      travel: true,
      profile: {
        select: {
          choices: {
            where: { field: "trade" },
            select: { master: { select: { name: true } } },
          },
        },
      },
    },
  });
  const trade =
    worker?.profile.choices[0]?.master.name || "skilled worker service";
  return createServiceSchema.parse({
    workerId,
    idempotencyKey: key,
    contactSource: source,
    mode:
      fix &&
      worker?.travel &&
      env.SKILLED_WORKER_INSTANT_SERVICE_ENABLED &&
      env.REDIS_URL
        ? "INSTANT"
        : "NORMAL",
    workType: trade,
    description: `Please contact me about ${trade}. This request uses my saved buyer profile and service location.`,
    contactName: user.fullName,
    contactPhone: user.phone,
    destinationAddress: location.address,
    city: location.city,
    locality: location.locality || location.city,
    latitude: location.latitude,
    longitude: location.longitude,
    destinationSource: "MANUAL",
    destinationConfirmed: true,
    shareAddressConsent: true,
    ...(fix ? { deviceLocation: fix } : {}),
  });
}
