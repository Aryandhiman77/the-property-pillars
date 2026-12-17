# Local private road routing

The service map renders OSRM's real driving-road GeoJSON as a blue line with a white outline. Recenter fits the full road geometry, including bends outside the worker/destination marker bounds. Authorized service snapshots retain routing duration internally, but the customer and worker dashboards display road distance without ETA or speed. Missing routes are never replaced by a fabricated line. Routing does not include live traffic.

Acceptance shares only the worker's confirmed starting pin and address. No route is requested or exposed until **Start this service**. After Start, that confirmed pin supplies the initial route while GPS is acquiring; fresh worker GPS replaces it under the same session/version fences. Overlapping participant icons are separated visually without changing route coordinates.

## Starting locally

```sh
npm run routing:local
npm run dev
```

When instant services are enabled, the development launcher ensures the local Redis cache and loopback routing engine are healthy before starting the backend. An already healthy router is reused. Remote routing hosts are not started or altered by the helper.

Windows can run the native OSRM executable independently of Docker Desktop/WSL. The helper downloads the official [OSRM v26.11.0 Windows archive](https://github.com/Project-OSRM/osrm-backend/releases/tag/v26.11.0), verifies SHA-256, starts a hidden background process bound only to `127.0.0.1:5000`, uses one thread and memory-mapped graph files, and disables request logging. No Google Maps key, billing API or public routing endpoint is used. Exact service coordinates stay in the private backend/routing process.

Runtime configuration uses the existing `OSRM_BASE_URL`, defaulting to `http://127.0.0.1:5000`. `OSRM_NATIVE_BIN` can specify a directory containing compatible native OSRM executables. On Linux, installed `osrm-*` commands or that directory are used. Existing container tooling remains available separately through `scripts/osrm-runtime.mjs`.

## Preparing the regional roads

```sh
# Existing isolated preprocessing tools live here in this workspace.
python -m pip install --target .runtime/osrm/tools osmium==4.3.2
npm run routing:local:prepare
```

Preparation verifies public [Haryana, Punjab and Chandigarh OSM extracts](https://download.openstreetmap.fr/extracts/asia/india/), clips complete highway geometries and applicable turn restrictions to the Ambala–Chandigarh region, deduplicates OSM IDs using their latest object versions, and runs OSRM's official driving profile through extract/partition/customize. No sample or fabricated roads are generated. Public map downloads contain regional road data; no customer/worker coordinates are sent to the extract host.

The native preparation covers `[76.55,30.1,77.1,30.9]` (west/south/east/north), including Ambala, Chandigarh and Panchkula and their connecting roads. It is regional coverage, not all of India. Other regions need appropriate prepared road data. The existing Docker preparation workflow supports a larger northern-India extract on a machine with sufficient memory. The graph manifest records coverage; connectivity/snapping is validated by OSRM itself, and unsupported locations return `NoRoute`/`NoSegment`.

An all-India source extract is available from [Geofabrik](https://download.geofabrik.de/asia/india/index.html), so separate downloads for every city are not required. That raw PBF still needs OSRM preprocessing and suitable host memory/storage before it becomes a routable graph. It has not been downloaded or activated here. The current online OpenFreeMap display tiles are separate from the private, locally hosted OSRM route engine.

Datasets persist under ignored `.runtime/osrm/` directories; binary/source/download caches and process logs are under ignored `tmp/local-osrm/`. New preparation creates a versioned graph and selects it only after successful native validation. Native selection uses `active-native.json`; the existing Docker `active.json` is preserved. Replacing a dataset in a running router requires restarting that router with the new selection; the startup helper does not kill an unrelated healthy service on the configured port.

OpenStreetMap ODbL attribution remains visible on the map. Binary archive SHA-256:

```text
a94d8b02b4df0fb3436fc3891de862a132bf5b8f90d5697ddbad63ce82559921
```

Official v26.11.0 source/profile archive SHA-256:

```text
d08387e3cb2faad4acdcfaca6ebdacc7faab16e73662c2a6a9558b7450908372
```

## Complete India deployment

The country preparation workflow uses one uncut Geofabrik India PBF and the pinned OSRM MLD driving profile, so routes can cross state boundaries. Tiles and Google previews do not provide routing coverage. This workflow does not use a paid API or send service coordinates to a public routing server.

```sh
npm run routing:india:preflight
npm run routing:india:prepare
# Note the india-<timestamp> version printed after successful preparation.
# Run the candidate alongside the current router, without selecting it yet:
OSRM_PORT=5001 node scripts/osrm-runtime.mjs start --version=india-<timestamp> --project=tpp-routing-candidate
OSRM_BASE_URL=http://127.0.0.1:5001 npm run routing:india:check -- --version=india-<timestamp>
node scripts/osrm-runtime.mjs select --version=india-<timestamp>
node scripts/osrm-runtime.mjs start
npm run routing:india:check
```

These shell examples target a Linux host with Docker. Preparation currently budgets 24 GiB container RAM, at least 26 GiB free host RAM and 64 GiB free disk; serving budgets 12 GiB RAM. These are conservative operational budgets, not measured guarantees. Check actual peak usage and tune capacity before deployment. Preparation stops before downloading when resources are insufficient and never replaces the active dataset. Existing Windows/native regional routing continues to work; the India build uses the container workflow.

Country readiness requests actual road geometry in Ambala, Delhi, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad, Guwahati, Srinagar, Kochi, Ahmedabad and Port Blair, plus an Ambala–Delhi interstate route. Selection requires a successful country check tied to the dataset source checksum and runtime image. These checks sample coverage rather than certify every road. Remote areas and disconnected islands still depend on OSM road connectivity and driving access; an impossible road route returns NoRoute instead of an invented connection. Preserve previous dataset versions for rollback. Public map downloads are free, but machine/storage costs still depend on the hosting plan.

`npm run routing:test` tests the resource gate, coordinate ordering, nationwide readiness sequence and rejection of regional/no-route responses without needing an India download. A test pass does not mean the India graph has been prepared or activated.

## Existing regional verification

Real local engine checks returned 2,252.7 m / 264.5 s within Ambala Cantt, 54,492.8 m / 2,962.1 s between Ambala and Chandigarh, and 1,816 m / 166.1 s within Chandigarh. Coordinates used for these readiness checks are synthetic/public test locations, not customer records.

Five provider tests verify normalized geometry/duration, coordinate order, missing coverage, concurrency limits and outage controls using a separate Redis test database. The browser service test checks a real 355.4 m route, estimated arrival/distance UI, mobile rendering and actual painted blue geometry, while retaining address-based acceptance and explicit live GPS authorization. Physical-device navigation and live traffic are not validated by these automated tests.
