import { Prisma } from "@prisma/client";
import { z } from "zod";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
import { fixSchema, metres } from "./security.js";

export const rememberedLocationSchema = fixSchema.extend({
  consent: z.literal(true),
  address: z.string().trim().min(8).max(1000).optional(),
  city: z.string().trim().min(2).max(120).optional(),
  locality: z.string().trim().max(200).optional(),
});
export function validateInitialLocation(fix: z.infer<typeof fixSchema>) {
  if (
    fix.accuracy > env.SKILLED_WORKER_GPS_MAX_ACCURACY_METERS ||
    Math.abs(Date.now() - fix.deviceAt) > env.SKILLED_WORKER_GPS_MAX_AGE_MS
  )
    throw new ApiError(
      422,
      "GPS_QUALITY",
      "Obtain a fresh precise location, or explicitly select a normal enquiry with a manual destination.",
    );
}
export async function rememberLocation(
  tx: Prisma.TransactionClient,
  userId: string,
  fix: z.infer<typeof fixSchema> & {
    address?: string;
    city?: string;
    locality?: string;
  },
) {
  validateInitialLocation(fix);
  const now = Date.now();
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: { privateLocation: true },
  });
  const previous = user.privateLocation as {
    latitude: number;
    longitude: number;
    address?: string;
    city?: string;
    locality?: string;
  } | null;
  const labels =
    previous && metres(previous, fix) <= 200
      ? {
          address: previous.address,
          city: previous.city,
          locality: previous.locality,
        }
      : {};
  await tx.user.update({
    where: { id: userId },
    data: {
      privateLocation: {
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy: fix.accuracy,
        deviceAt: fix.deviceAt,
        receivedAt: now,
        consentAt: now,
        source: "GPS",
        ...Object.fromEntries(
          Object.entries({
            ...labels,
            address: fix.address ?? labels.address,
            city: fix.city ?? labels.city,
            locality: fix.locality ?? labels.locality,
          }).filter(([, value]) => value !== undefined),
        ),
        expiresAt: now + env.SKILLED_WORKER_PRIVATE_LOCATION_DAYS * 86400000,
      },
    },
  });
}
