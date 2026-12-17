// One continuous graph is necessary for routes crossing state boundaries.
export const regions = {
  chandigarh: {
    url: "https://download.openstreetmap.fr/extracts/asia/india/chandigarh.osm.pbf",
    checksum: "https://download.openstreetmap.fr/extracts/asia/india/chandigarh.osm.pbf.md5",
    memory: "768m", minimum: 768 * 1024 ** 2, disk: 1024 ** 3, runtimeMemory: "2g",
  },
  "north-india": {
    url: "https://download.geofabrik.de/asia/india/northern-zone-latest.osm.pbf",
    checksum: "https://download.geofabrik.de/asia/india/northern-zone-latest.osm.pbf.md5",
    memory: "4g", minimum: 5 * 1024 ** 3, disk: 12 * 1024 ** 3, runtimeMemory: "4g",
  },
  india: {
    url: "https://download.geofabrik.de/asia/india-latest.osm.pbf",
    checksum: "https://download.geofabrik.de/asia/india-latest.osm.pbf.md5",
    // Conservative initial resource budgets, not guarantees of peak usage.
    memory: "24g", minimum: 26 * 1024 ** 3, disk: 64 * 1024 ** 3, runtimeMemory: "12g",
  },
};

export function assertResources(region, memory, disk) {
  const config = regions[region];
  if (!config) throw Error("Choose --region=" + Object.keys(regions).join("|"));
  if (memory < config.minimum || disk < config.disk)
    throw Error(`${region} preparation needs at least ${(config.minimum / 1024 ** 3).toFixed(2)} GiB free RAM and ${config.disk / 1024 ** 3} GiB free disk under the configured build budget. Available: ${(memory / 1024 ** 3).toFixed(2)} GiB RAM, ${(disk / 1024 ** 3).toFixed(2)} GiB disk. Prepare on a larger machine; the active dataset is unchanged.`);
  return config;
}

// All coordinates use OSRM order: longitude, latitude.
export const indiaRouteChecks = [
  {name:"Ambala", from:[76.8666,30.3365], to:[76.875,30.345]},
  {name:"Delhi", from:[77.219,28.6328], to:[77.231,28.623]},
  {name:"Mumbai", from:[72.835,18.94], to:[72.825,18.955]},
  {name:"Bengaluru", from:[77.5946,12.9716], to:[77.606,12.98]},
  {name:"Chennai", from:[80.2707,13.0827], to:[80.259,13.074]},
  {name:"Kolkata", from:[88.351,22.565], to:[88.36,22.555]},
  {name:"Hyderabad", from:[78.4867,17.385], to:[78.475,17.395]},
  {name:"Guwahati", from:[91.745,26.182], to:[91.76,26.177]},
  {name:"Srinagar", from:[74.825,34.07], to:[74.836,34.077]},
  {name:"Kochi", from:[76.29,9.98], to:[76.3,9.99]},
  {name:"Ahmedabad", from:[72.58,23.026], to:[72.59,23.036]},
  {name:"Port Blair", from:[92.73,11.665], to:[92.735,11.675]},
  {name:"Interstate Ambala to Delhi", from:[76.8666,30.3365], to:[77.219,28.6328]},
];

export async function checkIndiaRoutes(baseUrl, request = fetch) {
  const passed = [];
  for (const point of indiaRouteChecks) {
    const url = new URL(`/route/v1/driving/${point.from.join(",")};${point.to.join(",")}`, baseUrl);
    url.search = "overview=full&geometries=geojson&steps=false&radiuses=1000;1000";
    const response = await request(url, {signal:AbortSignal.timeout(15000), redirect:"error"});
    const body = await response.json(), route = body.routes?.[0];
    if (!response.ok || body.code !== "Ok" || !Number.isFinite(route?.distance) || route.distance <= 0 || route.geometry?.type !== "LineString" || !Array.isArray(route.geometry.coordinates) || route.geometry.coordinates.length < 2)
      throw Error(`India routing readiness failed at ${point.name}: ${body.code || response.status}. Do not activate this dataset.`);
    passed.push({name:point.name, distanceMeters:route.distance, geometryPoints:route.geometry.coordinates.length});
  }
  return passed;
}
