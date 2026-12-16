import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

test(
  "private regional OSRM provider, coordinate order and outage controls",
  { skip: process.env.RUN_OSRM_INTEGRATION !== "1", timeout: 300000 },
  async (t) => {
    process.env.DATABASE_URL ??= parseEnv(
      readFileSync(new URL("../../.env", import.meta.url), "utf8"),
    ).DATABASE_URL;
    process.env.NODE_ENV = "test";
    process.env.REDIS_URL = process.env.ROUTING_TEST_REDIS_URL || "redis://127.0.0.1:56379";
    process.env.OSRM_BASE_URL = "http://127.0.0.1:5000";
    const { osrmProvider, routingHealth } =
        await import("../src/skilled-services/routing-provider.js"),
      { serviceRedis, closeServiceRedis } =
        await import("../src/skilled-services/runtime.js");
    const redis = await serviceRedis(),
      original = globalThis.fetch,
      origin = { longitude: 76.785, latitude: 30.735 },
      destination = { longitude: 76.795, latitude: 30.745 };
    const reset = () =>
      redis.del([
        "tpp:skilled:osrm:open",
        "tpp:skilled:osrm:failures",
        "tpp:skilled:osrm:slot:0",
        "tpp:skilled:osrm:slot:1",
      ]);
    await reset();
    try {
      await t.test(
        "real MLD driving route matches the local engine distance duration and GeoJSON",
        async () => {
          assert.equal((await routingHealth()).available, true);
          const response = await original(
            "http://127.0.0.1:5000/route/v1/driving/76.785,30.735;76.795,30.745?overview=full&geometries=geojson&steps=false&alternatives=false&radiuses=1000;1000",
          );
          const body = await response.json(),
            route = await osrmProvider.route(origin, destination);
          assert.equal(body.code, "Ok");
          assert.equal(route.distanceMeters, body.routes[0].distance);
          assert.equal(route.etaSeconds, Math.ceil(body.routes[0].duration));
          assert.deepEqual(route.geometry, body.routes[0].geometry);
          assert(
            route.geometry.coordinates.every(
              (point) =>
                point[0] > 76 &&
                point[0] < 78 &&
                point[1] > 30 &&
                point[1] < 32,
            ),
          );
          console.log(
            JSON.stringify({
              realOsrm: true,
              distanceMeters: route.distanceMeters,
              etaSeconds: route.etaSeconds,
              geometryPoints: route.geometry.coordinates.length,
            }),
          );
        },
      );
      await t.test(
        "outside coverage has no fabricated route and does not trip the outage circuit",
        async () => {
          await assert.rejects(
            osrmProvider.route({ latitude: 0, longitude: 0 }, destination),
            /No route in this dataset/,
          );
          assert.equal(await redis.get("tpp:skilled:osrm:open"), null);
        },
      );
      await t.test(
        "shared concurrency cap rejects a third call without sending it upstream",
        async () => {
          let count = 0;
          const gates: (() => void)[] = [];
          globalThis.fetch = (async () => {
            count++;
            await new Promise<void>((resolve) => gates.push(resolve));
            return new Response(
              JSON.stringify({
                code: "Ok",
                routes: [
                  {
                    distance: 50,
                    duration: 10,
                    geometry: {
                      type: "LineString",
                      coordinates: [
                        [76.785, 30.735],
                        [76.795, 30.745],
                      ],
                    },
                  },
                ],
              }),
            );
          }) as typeof fetch;
          const requests = [
            osrmProvider.route(origin, destination),
            osrmProvider.route(origin, destination),
          ];
          for (let i = 0; i < 100 && count < 2; i++)
            await new Promise((resolve) => setTimeout(resolve, 10));
          assert.equal(count, 2);
          await assert.rejects(
            osrmProvider.route(origin, destination),
            /Routing busy/,
          );
          gates.forEach((release) => release());
          await Promise.all(requests);
          assert.equal(count, 2);
        },
      );
      await t.test(
        "malformed responses have bounded retries and a shared circuit breaker",
        async () => {
          let count = 0;
          globalThis.fetch = (async () => {
            count++;
            return new Response(
              JSON.stringify({
                code: "Ok",
                routes: [
                  {
                    distance: -1,
                    duration: 3,
                    geometry: {
                      type: "LineString",
                      coordinates: [
                        [999, 30],
                        [76, 30],
                      ],
                    },
                  },
                ],
              }),
            );
          }) as typeof fetch;
          for (let i = 0; i < 3; i++)
            await assert.rejects(
              osrmProvider.route(origin, destination),
              /Routing temporarily unavailable/,
            );
          assert.equal(count, 6);
          await assert.rejects(
            osrmProvider.route(origin, destination),
            /Routing temporarily unavailable/,
          );
          assert.equal(count, 6);
          assert.equal(await redis.get("tpp:skilled:osrm:open"), "1");
        },
      );
    } finally {
      globalThis.fetch = original;
      await reset();
      await closeServiceRedis();
    }
  },
);
