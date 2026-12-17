import {test} from "node:test";
import assert from "node:assert/strict";
import {assertResources, regions, indiaRouteChecks, checkIndiaRoutes} from "./osrm-regions.mjs";

test("India uses a complete source and preflight refuses undersized hosts", () => {
  assert.equal(regions.india.url, "https://download.geofabrik.de/asia/india-latest.osm.pbf");
  assert.throws(() => assertResources("india", 2 * 1024 ** 3, 40 * 1024 ** 3), /active dataset is unchanged/);
  assert.equal(assertResources("india", 32 * 1024 ** 3, 100 * 1024 ** 3), regions.india);
});

test("India readiness checks local roads across the country and a state boundary", async () => {
  const requests = [];
  const results = await checkIndiaRoutes("http://127.0.0.1:5001", async url => {
    requests.push(url);
    return {ok:true, json:async () => ({code:"Ok", routes:[{distance:1200, geometry:{type:"LineString", coordinates:[[77,28],[77.01,28.01]]}}]})};
  });
  assert.equal(results.length, indiaRouteChecks.length);
  assert.ok(results.some(row => row.name === "Port Blair"));
  assert.ok(results.some(row => row.name === "Guwahati"));
  assert.ok(results.some(row => row.name.startsWith("Interstate")));
  assert.ok(requests.every(url => url.host === "127.0.0.1:5001"));
  assert.equal(requests[0].pathname, "/route/v1/driving/76.8666,30.3365;76.875,30.345");
});

test("Regional or disconnected graphs fail nationwide readiness without fabricated routes", async () => {
  let calls = 0;
  await assert.rejects(checkIndiaRoutes("http://127.0.0.1:5001", async () => ({ok:true, json:async () => ++calls === 1
    ? {code:"Ok", routes:[{distance:100, geometry:{type:"LineString", coordinates:[[77,28],[77.01,28.01]]}}]}
    : {code:"NoSegment"}})), /failed at Delhi/);
  assert.equal(calls, 2);
});
