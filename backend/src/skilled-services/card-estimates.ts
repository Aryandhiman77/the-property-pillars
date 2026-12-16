import { env } from "../config/env.js";
import { pointKey, routeKey, serviceRedis } from "./runtime.js";
/** Receives only the requesting customer's authorized active service IDs.
 * No coordinates leave this adapter and it never calls the routing provider. */
export async function cardEstimates(
  services: { id: string; trackingId: string; trackingVersion: number }[],
) {
  const ids = services.map((service) => service.id);
  const result = new Map<
    string,
    {
      arrivalAt: number;
      distanceMeters: number;
      freshUntil: number;
      serverTimestamp: number;
    }
  >();
  if (!ids.length) return result;
  try {
    const redis = await serviceRedis(),
      values = await redis.mGet(
        ids.flatMap((id) => [pointKey(id), routeKey(id)]),
      ),
      now = Date.now();
    for (const [index, id] of ids.entries()) {
      const point = values[index * 2] ? JSON.parse(values[index * 2]!) : null,
        route = values[index * 2 + 1]
          ? JSON.parse(values[index * 2 + 1]!)
          : null;
      if (!point || !route) continue;
      const service = services[index]!;
      if (
        point.trackingId !== service.trackingId ||
        point.trackingVersion !== service.trackingVersion ||
        route.trackingVersion !== service.trackingVersion
      )
        continue;
      const freshUntil = Math.min(
        point.receivedAt + env.SKILLED_WORKER_TRACKING_STALE_MS,
        route.calculatedAt + env.SKILLED_WORKER_LOCATION_TTL_SECONDS * 1000,
      );
      if (
        freshUntil > now &&
        Number.isFinite(route.estimatedArrivalAt) &&
        Number.isFinite(route.distanceMeters)
      )
        result.set(id, {
          arrivalAt: route.estimatedArrivalAt,
          distanceMeters: route.distanceMeters,
          freshUntil,
          serverTimestamp: now,
        });
    }
  } catch {
    /* Offline routing/Redis must not break saved enquiry states. */
  }
  return result;
}
