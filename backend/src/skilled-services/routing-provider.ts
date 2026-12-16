import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { ServiceRoute } from "@the-property-pillar/contracts";
import { env } from "../config/env.js";
import { serviceRedis } from "./runtime.js";
export interface RoutingProvider {
  route(
    origin: { latitude: number; longitude: number },
    destination: { latitude: number; longitude: number },
  ): Promise<Pick<ServiceRoute, "distanceMeters" | "etaSeconds" | "geometry">>;
}
const coordinate = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);
const responseSchema = z.object({
  code: z.literal("Ok"),
  routes: z
    .array(
      z.object({
        distance: z.number().nonnegative(),
        duration: z.number().nonnegative(),
        geometry: z.object({
          type: z.literal("LineString"),
          coordinates: z.array(coordinate).min(2).max(50000),
        }),
      }),
    )
    .min(1),
});
const prefix = "tpp:skilled:osrm:";
export const osrmProvider: RoutingProvider = {
  async route(origin, destination) {
    const redis = await serviceRedis();
    if (await redis.get(prefix + "open"))
      throw new Error("Routing temporarily unavailable");
    const token = randomUUID();
    let slot: string | undefined;
    for (let i = 0; i < env.OSRM_MAX_CONCURRENCY; i++) {
      const key = prefix + "slot:" + i;
      if (
        await redis.set(key, token, {
          NX: true,
          PX: env.OSRM_REQUEST_TIMEOUT_MS * 2 + 5000,
        })
      ) {
        slot = key;
        break;
      }
    }
    if (!slot) throw new Error("Routing busy");
    try {
      const url = new URL(
        "/route/v1/" +
          env.OSRM_ROUTING_PROFILE +
          "/" +
          origin.longitude +
          "," +
          origin.latitude +
          ";" +
          destination.longitude +
          "," +
          destination.latitude,
        env.OSRM_BASE_URL,
      );
      url.search = new URLSearchParams({
        overview: "full",
        geometries: "geojson",
        steps: "false",
        alternatives: "false",
        radiuses: "1000;1000",
      }).toString();
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(url, {
            signal: AbortSignal.timeout(env.OSRM_REQUEST_TIMEOUT_MS),
            redirect: "error",
            headers: { Accept: "application/json" },
          });
          const body = await response.json();
          if (body?.code === "NoRoute" || body?.code === "NoSegment")
            throw Object.assign(new Error("No route in this dataset"), {
              noRoute: true,
            });
          if (!response.ok) throw new Error("Routing upstream unavailable");
          const data = responseSchema.parse(body).routes[0]!;
          await redis.del(prefix + "failures");
          return {
            distanceMeters: data.distance,
            etaSeconds: Math.ceil(data.duration),
            geometry: data.geometry,
          };
        } catch (error) {
          if ((error as { noRoute?: boolean }).noRoute) throw error;
          if (attempt === 0) {
            await new Promise((resolve) => setTimeout(resolve, 200));
            continue;
          }
          const failures = Number(await redis.incr(prefix + "failures"));
          await redis.expire(prefix + "failures", 60);
          if (failures >= 3) await redis.set(prefix + "open", "1", { EX: 30 });
          throw new Error("Routing temporarily unavailable");
        }
      }
      throw new Error("Routing temporarily unavailable");
    } finally {
      await redis.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end; return 0",
        { keys: [slot], arguments: [token] },
      );
    }
  },
};
export async function routingHealth() {
  try {
    const response = await fetch(new URL("/", env.OSRM_BASE_URL), {
        signal: AbortSignal.timeout(1500),
        redirect: "error",
      }),
      body = await response.json();
    return {
      provider: "osrm",
      available: body?.code === "InvalidUrl",
      modes: ["DRIVE"],
      traffic: false,
    };
  } catch {
    return {
      provider: "osrm",
      available: false,
      modes: ["DRIVE"],
      traffic: false,
    };
  }
}
