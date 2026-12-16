# Recovery audit — 9 December 2026

Approved replacement: MapLibre GL JS + OpenFreeMap + private self-hosted OSRM. The earlier Google-specific sections in the previous implementation report are historical and are superseded by this recovery work.

Current branch `main`; recent commits `1752e3f`, `1691f7e`, `8904249`. No staged changes. The working tree already contains the previous frontend/backend workspace move and extensive unrelated edits/untracked files; these are preserved. No reset/clean/checkout or applied-migration edit will be used.

| Existing task | Recovery classification |
| --- | --- |
| Existing auth/tenant/role integration, enquiry extension, strict lifecycle and partial unique indexes | Complete and working in the 20-test backend integration run |
| Participant privacy, private Socket.IO rooms, Redis TTL/fencing, cancel/completion races | Complete in integration tests; retain and extend coverage |
| Secure OTP + existing public review integration and uniqueness | Complete in integration tests; retain |
| Durable notification/outbox, retry, SMTP integration | Working in tests; real recipient delivery pending (SMTP authentication verified without mail) |
| Frontend/backend production compile and Prisma schema validation | Passing before this recovery |
| Customer/worker/admin dashboard integration | Implemented; needs detailed counts/timestamps, ID removal and new routing-health UI |
| Browser GPS resume/reconnect | Requires fixes: latest browser run failed waiting for resume confirmation to close, despite an earlier full run passing |
| Google JS map, Routes API provider and encoded polyline | Implemented but cancelled; replace only this module |
| MapLibre/OpenFreeMap, OSRM provider/private infrastructure/dataset | Not yet implemented at audit |
| Busy-aware public profile/discovery and supported-mode availability | Partially implemented; travel toggle alone currently drives availability |
| Physical-device GPS and live VPS/TLS verification | Requires external environment; not verified |

Applied service migration: `20261209163000_skilled_worker_services`; retain unchanged. No new models or duplicate APIs are needed for the mapping swap. Existing timestamps/history can supply richer presentation without schema replacement.

Local infrastructure audit: Windows host about 16 GiB RAM, about 2.2 GiB free at inspection; Docker has about 7.6 GiB/8 CPUs with several unrelated services already consuming memory. Do not stop or alter those services. Use limited CPU/memory containers and a small real Chandigarh extract for initial routing verification. Geofabrik Northern Zone is about 215 MB PBF; larger preprocessing requires a separately adequate machine/resource check. OSRM port must be loopback/private only. No live VPS access or deployment is assumed.

Plan: private OSRM preparation/readiness/versioned-data tooling; normalized GeoJSON route provider with outage protection; browser-only reusable MapLibre map; truthful availability/modes/ETA and detailed timestamp/count dashboards; remove visible technical references from UI/mail; retain privacy/OTP/review protections; rerun actual OSRM, backend, two-session browser, responsive/build/regression checks; report the requested 36 deliverables and unverified external work explicitly.
