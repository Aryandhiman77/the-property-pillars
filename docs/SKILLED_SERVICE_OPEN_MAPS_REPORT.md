# Skilled Worker Instant Service — free maps recovery

Current location flow, 14 December 2026: [GPS accuracy and locality-label correction](LOCATION_ACCURACY_AND_LABELS.md) tightens website GPS acceptance and fixes stale/incorrect labels. [Shared website location and addresses](SHARED_LOCATION_ADDRESS_FLOW.md) supersedes the separate worker-address form. The default private address now supplies the worker pin. Address editing retains the [OpenMaps confirmation flow](OPENMAPS_CONFIRMATION_FLOW.md), which supersedes the historical overlay behaviour below.

Verification date: 10 December 2026 (Asia/Kolkata). This report supersedes the Google-specific setup and results in the earlier service report. It distinguishes local automated verification from production and physical-device verification. No live deployment or existing environment-file overwrite was performed.

Profile update, 11 December 2026: worker profiles now have one Account step containing Work and rate. Work purpose retains the existing trade classification. Experience, Service area, Communication, editable travel and manual availability/date fields have been removed. A single required, precise saved Maps pin supplies the work location; city labels for discovery are derived from that pin without additional profile location inputs. Migration `20261211120000_worker_default_travel` defaults new and existing workers to the travel-on flow. Migration `20261211140000_worker_booking_availability` enforces one active booking across normal and instant requests; acceptance sets Busy, and verified OTP completion releases the slot. Existing cancellation rules remain supported. Ordinary worker enquiries are adopted into the same OTP-protected service lifecycle when accepted, without inventing instant-tracking consent. Explicit GPS permission for an active instant service still applies. Earlier references below to editable travel/availability settings and an instant-only booking constraint describe the previous design.

11 December follow-up verification: worker profile/ordinary-enquiry integration passed 2/2; Redis/Socket.IO service suite passed 25/25, including simultaneous normal/instant acceptance, database uniqueness and wrong/correct OTP release. Backend/frontend typechecks and targeted frontend lint passed. The single account form, absence of manual availability/date inputs, one Save action, one-time accurate pin lookup and 360/390/768/1440px layouts passed browser checks. Synthetic fixtures were cleaned; the existing normal development environment and its previously documented feature-configuration requirements were preserved.

## 1. Paused implementation status

11 December edit-only correction (supersedes always-layered normal view below): initial and confirmed views now mount only the plain Google iframe; no free-map canvas or custom marker exists outside editing. Edit alone mounts the coordinate engine, whose canvas is permanently transparent and whose own controls are hidden. Its single teal marker stays above the Google background and accepts drag/tap selection. Free tiles are not shown during Google reloads or camera movement. Selection is blocked while the Google background is loading. Use/Cancel unmount the engine and restore the plain preview/address view; the required address/link visibility rules remain intact. Browser checks passed absence of free-map DOM outside editing, invisible source canvas/controls, high-z marker drag and map tap, exact selected-coordinate persistence, Use/Cancel, save/reload and 360/390/768/1440 layouts. Frontend typecheck and targeted lint passed. No paid SDK or reverse-geocoding provider was activated; physical GPS was simulated in browser checks.

11 December stacked preview (supersedes the separate-view layout below): the profile now uses one equal-size frame. The free map is the lower layer, a keyless Google iframe is above its canvas, and the original MapLibre pin is above the iframe at local z-index 40. Google is used as a non-interactive background; the free map owns selection, dragging, north-up camera, recenter and integer zoom. Google background URLs use the free camera center with the 512px-to-256px zoom conversion, and omit a second Google pin. During camera movement or a new iframe load, the free map remains visible; the Google background reappears on load. Fullscreen includes both layers. Source links and an actual Open in Maps link remain outside/above the locked preview. Required address/map input visibility and explicit Use/Cancel saving rules are preserved. This controls URL camera parameters; the app still cannot inspect the cross-origin iframe's internal camera, so no universal pixel-alignment guarantee is claimed. No paid Google SDK, geocoding key or Geoapify provider was enabled.

Stacked-preview verification: frontend/backend typechecks, targeted lint, 11 GPS/coordinate unit tests and the two worker profile/service integration tests passed. Browser checks passed one-frame bounds, actual Google background, high-z own-marker drag, zoom/center parameters, pan without changing selected coordinates, recenter, fullscreen toggle, Use/Cancel, save/reload and 360/390/768/1440 layouts. An observed concurrent initial-profile creation P2002/500 was fixed by recovering the winning user-role record; four parallel first reads are covered in the profile integration test. GPS was simulated. Control placement received a final visual check.

11 December free-map-first coordinate sync (supersedes the single-map preview layout below): the free map is mounted even before selecting a location, without inventing or saving a default coordinate. GPS supplies a full-precision pin to the free map first. A readiness callback fires after the actual marker is positioned and the camera is initialized; only then is the keyless Google iframe mounted using the same latitude/longitude for both `q` and `ll`. Confirmed and editing views display the maps separately. In editing mode the draft pin dynamically updates the Google preview; Use applies it and Cancel restores the confirmed pin/address. The required Worker address/Maps input visibility rules remain in place. Marker z-index is local to the free map; no cross-iframe overlay or camera synchronization is claimed. Google iframe panning/zooming is independent of the free map and does not change the saved selection. No paid SDK or reverse-geocoding provider was activated.

Free-first verification: a real-browser test deliberately withheld the free-map style response and confirmed that no Google preview request occurred before pin readiness. Exact initial and edited coordinate equality, save/reload, Use/Cancel, address preservation, 360/390/768/1440 layouts, actual Google iframe rendering and absence of paid app SDK loads/runtime errors passed. Frontend typecheck and targeted map-component lint passed. GPS was simulated for these checks.

11 December required-field refinement: Worker address and Maps link are now both required. Normal view places Worker address with Use my location above the Google preview and hides the Maps link input. Editing a pin swaps the address input for the required Maps link input and free editor. Use/Cancel restore the address view without changing its text. Profile completion includes the address, and both UI save and API patch validation reject missing address/maps. Browser verification passed save/reload, real API 422 responses and 360/390/768/1440px layouts. Shared build, app typechecks, targeted lint and the worker completion/contract test passed; the opt-in booking integration test was not rerun for this form refinement.

11 December latest profile flow (supersedes confirmation-only GPS preview below): a successful accurate device fix now immediately selects the pin and shows the keyless Google iframe with a separate Edit location action. Edit reopens the free pinnable map; Use this location applies the draft and Cancel restores the prior pin. Poor-accuracy candidates still require manual pin confirmation. Manually pasted links retain confirmation before saving. Worker address is a separate optional editable text field, persisted through migration `20261211170000_worker_address`; changing its text does not move coordinates. A free address-provider integration was proposed but automatic approval rejected sending precise coordinates to Geoapify without explicit provider consent. No Geoapify requests or paid Google geocoding have been enabled, and automatic address pickup remains pending that consent and a free-plan key.

Free reverse-geocoding research: Geoapify advertises 3,000 credits/day, no credit card and commercial free-plan use with attribution (https://www.geoapify.com/pricing/). Its reverse endpoint returns address labels (https://apidocs.geoapify.com/docs/geocoding/reverse-geocoding/). These labels may omit house numbers or identify a nearby mapped feature, so manual corrections remain necessary. The current BigDataCloud free client endpoint supplies locality-level data rather than a complete street address. Public Nominatim is not an unrestricted replacement: its policy requires an informed provider choice, at most one request/second across the application, identifying requests, attribution and caching; autocomplete/bulk discovery is prohibited (https://operations.osmfoundation.org/policies/nominatim/).

Latest-flow verification: frontend/backend typechecks, shared build and targeted frontend lint passed. An isolated local worker browser check passed accurate-GPS-to-preview, Edit/Use/Cancel, manual address save/reload without coordinate changes, unconfirmed-link save blocking, approximate-fix manual confirmation, in-flight GPS cancellation and 360/390/768/1440px layouts. Actual Google iframe content rendered and no paid SDK loads or runtime errors were observed. GPS sensor samples were stubbed, so this is not a new physical-device accuracy measurement. The local additive address migration was applied; the project remains running on port 3000.

11 December confirmation-only preview (supersedes paired-map behavior below): an unconfirmed work location now shows only the free pin editor. Use this location confirms the selection, unmounts the editor and mounts the Google iframe with an Edit location button. Edit removes the iframe and reopens the free editor; Cancel restores the last confirmed location. Accurate and approximate GPS results remain drafts until confirmation, and pasted links must also be confirmed before profile save. Previously saved coordinates are treated as confirmed on load. Manual edit/confirm/cancel invalidates any in-flight GPS lookup so a late sensor result cannot reopen or overwrite a confirmed selection, including when reconfirming the same coordinate. The worker UI now uses only the free editor and confirmed iframe; its former Google SDK wrapper has been removed.

Confirmation verification: frontend typecheck and targeted lint passed. Real-browser checks verified zero Google iframe requests before confirmation, map/preview swapping, Edit/Cancel, blocked unconfirmed saving, actual isolated profile save and reload, accurate/±135m GPS drafts, cancellation of pending GPS, responsive 360/390/768/1440px layouts, Google preview rendering and zero paid SDK loads. Sensor readings are test stubs; map interactions and profile persistence use the real app. Screenshots: `tmp/confirm-work-map-*.png`. Test fixtures are cleaned after verification.

11 December paired maps: the work-location UI now renders the free editable map alongside a smaller Google iframe preview by default whenever a coordinate is available. The preview follows local draft click/drag selections after a 250ms debounce, before profile confirmation, and is isolated in a small child component so preview reload state does not recreate the editable map. Cancel resets the draft preview to the confirmed coordinate (or dismisses an approximate candidate); Use this location confirms the draft through the existing Maps-link field. Narrow containers stack the two maps without horizontal overflow. The Google JavaScript SDK remains disabled; this layout uses the existing coordinate-based iframe.

Paired-map verification: frontend typecheck and targeted lint passed. Real browser checks passed desktop left/right sizing, draft click/drag-to-preview updates before confirmation, Cancel restoration, confirmation-to-profile-link updates and 360/390/768/1440px layouts. Google preview controls, place labels, its red pin and attribution rendered in the smaller frame; screenshots are in `tmp/paired-work-maps-*.png`. The simulated ±135m sensor browser regression also passed, including manual confirmation, cancellation, denied permission and GPS-watch cleanup. Neither browser run loaded the paid Google Maps JavaScript SDK. Test fixtures are cleaned after verification.

11 December approximate-fix rendering regression: a worker with an empty Maps link and a ±135m device fix previously had no map, because the high-accuracy validator correctly rejected the fix but discarded the only manual-edit starting point. A typed accuracy error now carries that request's validated coordinate candidate into a separate worker draft. The free editor opens with the reported accuracy and optional accuracy circle, without changing the profile link or overwriting an existing pin. Only Use this location confirms the draft; Cancel restores the existing preview. The native high-accuracy request and strict automatic acceptance thresholds remain unchanged. Permission denial or a request with no valid candidate does not invent coordinates, and the Google paid-SDK guard remains off.

Approximate-fix verification: location tests passed 10/10, frontend typecheck and targeted lint passed. An isolated browser with a simulated fresh ±135m sensor reading verified real free-map rendering from an empty link, no automatic profile mutation, click/confirm updating the Google preview, Cancel preserving an existing confirmed pin, denied permission preserving that preview, stopped GPS watches and zero paid Google SDK requests. The sensor is simulated; map rendering and form interactions use the real app. Screenshot: `tmp/approximate-work-pin-editor.png`. The isolated fixture was cleaned.

11 December free pin editor: the owner selected pin adjustment without the paid Google SDK. Google preview mode now has an Adjust pin button that opens an OpenFreeMap/MapLibre editor at the current exact coordinates. Clicking or dragging updates a local draft marker; Use this location updates the profile Maps link and Google preview through the existing field change, while Cancel discards the draft. External coordinate edits remount the draft at the latest location. The editor explicitly uses OpenFreeMap's public style instead of any globally configured paid tile provider. Google SDK activation stays off; no API key, Places details or Google geocoding is needed for adjustment.

Free editor verification: frontend typecheck and targeted lint passed. A real-map browser check passed click/drag selection, draft confirmation/cancellation, exact profile-link/Google-preview updates, 360/390/768/1440px layouts and no application runtime errors. Both an isolated dummy-key guard test and the real browser recorded zero paid Google SDK loads. Desktop/mobile screenshots are in `tmp/free-work-pin-*.png`; duplicate attribution was removed while retaining the map source credits. Local development runs through `npm run dev` on port 3000. The isolated browser fixture is cleaned after verification.

11 December place selection follow-up: in the guarded Google SDK mode, shops/landmarks are clickable and their click-event coordinates move the custom pin through the existing Maps-link field update. The default place popup is suppressed. This does not fetch Places details, geocoding or routes. The Google iframe preview cannot report its internal map clicks to this app, so this behavior is not active in preview mode. SDK activation remains off pending confirmation of billing status under the owner's zero-payment requirement.

11 December high-accuracy follow-up: browser geolocation requests use `enableHighAccuracy: true`, `maximumAge: 0` and a 20-second deadline, including the site location button. The worker profile no longer opts into accepting an approximate first fix merely because its Maps link is editable. Profile lookup waits for a fresh fix within 20m reported accuracy, or accepts its best fresh fix within 50m at the deadline; poorer fixes leave the existing pin intact and display guidance. The GPS watch ends on completion, cancellation, permission denial or timeout. This requests device accuracy; it cannot override browser/OS permissions or guarantee a physical accuracy. The paid Google SDK activation guard remains off by default.

11 December zero-charge constraint: Maps JavaScript SDK activation now requires the explicit `NEXT_PUBLIC_GOOGLE_MAPS_INTERACTIVE_ENABLED=true` switch as well as a configured key. The switch defaults off, so merely adding a browser key cannot start Dynamic Maps loads from this component. Keep it off until the owner confirms the key type and verifies provider-side billing, API restrictions and quotas. Code and budget alerts cannot guarantee a normal billing-enabled key will incur no charges. A billing-free Google Maps Demo Key is for testing/prototyping only, with a provider-enforced daily stop; it is not a production credential. No real key was used or Cloud billing settings changed for this guard.

11 December work-location map change: the worker profile's saved work pin now uses Google Maps, independently of the MapLibre/private-OSRM live service map. The existing Google preview receives the full saved latitude/longitude in both its pin query and camera centre; location lookup or editing the Maps link updates that preview without address geocoding. When `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is configured, the same field uses the Maps JavaScript SDK with a custom teal draggable marker, map-click selection and Recenter. `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` can supply the production map ID (the documented demo map ID is the development fallback). Without a browser key, or on SDK failure, the UI honestly shows the Google iframe preview: dragging inside that cross-origin preview does not edit the saved pin. API configuration was absent locally, so real SDK rendering remains unverified; no key, billing account or environment-file change was made. Existing service routing, consent and booking rules are unchanged.

The existing Express API, Next.js frontend, Prisma service extension, session authentication, Socket.IO gateway, Redis coordination, transactional outbox and review integration were recovered and retained. Initial findings are in `SKILLED_SERVICE_RECOVERY.md`. The branch was `main` with extensive existing workspace relocation and unrelated changes; none were reset or cleaned.

Work-location map verification: frontend typecheck and targeted lint passed; location/coordinate tests passed 8/8. The real Google iframe rendered road/building labels, place icons, attribution and the saved numeric pin in the worker profile. Browser checks confirmed GPS-to-map updates, manually changed link-to-map updates, removal of stale maps for empty links, no MapLibre map in the profile, and no horizontal overflow at 360/390/768/1440px. A separately labelled SDK stub verified custom-marker click/drag persistence, external-coordinate recentering, Strict Mode cleanup and authentication-failure fallback; this does not establish live SDK, key or billing validity. Screenshot: `tmp/google-work-map-preview.png` (isolated local fixture).

## 2. Retained functionality

Existing role and tenant authorization, normal enquiries, service state transitions, idempotency, one-active-service-per-worker constraint, cancellation/completion locking, OTP controls, notification persistence and one customer/worker review rule remain in use. No duplicate auth, enquiry, review or socket subsystem was introduced.

## 3. Finished functionality

Private OSRM routing replaces the cancelled Google provider. Browser-only MapLibre maps, genuine busy-aware public worker availability, worker navigation, detailed customer history, real status counts/search/pagination, actual lifecycle dates, routing-health monitoring and readable notification content were connected to the existing flow. Arrival pauses travel sharing while keeping OTP completion mandatory.

## 4. Bugs fixed

Fixed unsupported transport modes being advertised, worker availability based only on travel preference, missing route-failure classification, NoRoute responses incorrectly opening the outage circuit, stale asynchronous routes overwriting newer movement, resumed GPS tests using an old device fix, missing worker-side navigation, lifecycle updates missing the acting user's other tabs, visible technical references, unrecorded timeline stages appearing complete and a missing tracking-point TypeScript guard. Browser testing also exposed map overlays waiting for every remote tile/glyph and a missing bundled module worker: initialization now uses style readiness and the version-matched worker asset, so tiles and road geometry actually paint. Snapshot reads no longer hold a database row lock while awaiting Redis. Recenter no longer overlaps zoom controls. The slow local integration run exceeded its previous parent timeout; its test budget was increased without removing assertions.

## 5. Google removed from instant service

The service map no longer loads Google JavaScript, the route provider no longer calls Google Routes, and route geometry is GeoJSON rather than encoded polylines. Service capability/configuration checks do not require a Google key. Navigation stays in the service's MapLibre map.

## 6. Unrelated maps preserved

Existing property/office/supplier/profile map fields and unrelated Google/Mapbox/OAuth/translation configuration remain intact. Shared Google map type declarations remain installed to avoid deleting unrelated support. No public OSRM demo endpoint is configured by the service.

## 7. MapLibre implementation

MapLibre 6's module worker is explicitly served from `/maplibre-worker/<SDK-version>/worker.mjs`. Automatic sibling URL inference fails after the SDK is bundled by Next and can leave DOM markers over a blank canvas. `scripts/sync-maplibre-worker.mjs` copies the installed SDK's exact worker, retaining its license header, during frontend builds and development startup; root postinstall also prepares it when frontend dependencies are installed. Generated versioned assets are ignored by Git and reproduced from the npm lockfile. No CDN worker, API key or duplicate map SDK is used. The recenter button is separate from zoom/fullscreen controls.

`service-map.tsx` imports MapLibre only in a client effect, initializes one map per mount, removes maps/markers/listeners on cleanup and uses ResizeObserver. GPS updates move existing markers; routes update an existing GeoJSON source. Destination selection, accuracy polygon, zoom, fullscreen, current-location and recenter controls are present. User panning is respected rather than resetting the camera on every GPS update. Loading/tile errors leave service details usable.

## 8. OpenFreeMap

Default style: `https://tiles.openfreemap.org/styles/liberty`, configurable with `NEXT_PUBLIC_MAP_STYLE_URL`. OpenFreeMap, OpenMapTiles and OpenStreetMap attribution are retained. Public tile services receive IP/viewport tile requests; private route GeoJSON and exact GPS API payloads stay within the authorized application. Replace the style/tiles with a self-hosted source if fully private basemaps are required. No offline tile downloader was added.

## 9. Self-hosted OSRM

`compose.osrm.yaml` uses the official pinned image `ghcr.io/project-osrm/osrm-backend:v26.11.0-debian@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b`. MLD preprocessing runs extract, partition and customize. Versioned processed data persists under `.runtime/osrm/`; manifest/profile/image checks guard startup. OSRM binds only `127.0.0.1:5000`, uses a read-only dataset, healthcheck and disabled request logging. The browser reaches routing only through the authenticated backend.

## 10. Coverage

The local verified dataset is the official OSM France Chandigarh extract, version `chandigarh-20261209122440522`. Downloaded provider MD5 and recorded SHA256 were checked before preparation. Complete OSM ways can contain remote nodes: the computed node bounding box is metadata, not a promise of route coverage. Chandigarh sample roads were verified; Punjab/Haryana/Delhi/all-India coverage is NOT claimed. The script also supports Geofabrik Northern Zone preparation for a sufficiently provisioned host; that larger dataset has not been prepared here.

## 11. Profiles

Only the genuinely prepared car/driving profile is supported and accepted. Walking, cycling and dedicated motorcycle routes are not offered. Separate preprocessing and runtime configuration are required before supporting them. OSRM estimates exclude live traffic and are not arrival guarantees.

## 12. Real routing integration

The local private engine returned a real route from longitude/latitude `[76.785,30.735]` to `[76.795,30.745]`: 1,816 metres, 166.1 raw seconds (167 normalized), 40 GeoJSON points. The integration suite compares normalized distance, duration and full geometry against the actual OSRM HTTP response, checks coordinate order and verifies unsupported coverage does not fabricate an ETA. Provider outage/concurrency cases use explicit test mocks after the real route check.

## 13. Database and migration

Existing `WorkspaceItem` service enquiries are linked to `SkilledWorkerService`, `SkilledServiceTracking` and `SkilledServiceDelivery`; reviews reuse `AdvertiserReview`. No mapping-replacement migration was needed. Applied migration `20261209163000_skilled_worker_services` was retained byte-for-byte; SHA256 matches the applied migration checksum. PostgreSQL remains authoritative for state, dates, OTP and reviews. Raw GPS history is not written to PostgreSQL.

## 14. WebSocket gateway

The existing `/services` namespace at `/api/v1/services/socket.io/` uses session cookies, allowed Origin, server-assigned private rooms, role/tenant/participation checks and periodic session revalidation. Lifecycle events reach both participants, including multiple tabs; persisted notifications target their intended recipient. Exact GPS/ETA socket events target only the authorized customer's room. Worker navigation reads its own service through a separately authorized REST endpoint. Redis adapter/fences support multiple API instances; multi-instance production deployment has not been exercised locally.

## 15. GPS and ETA

Browser stress checks found avoidable lock contention. Snapshot cache reads now finish before acquiring the service row lock, followed by authoritative participant/status/publisher/version checks before returning any GPS. A delayed cache reply cannot bypass cancellation. Client sync requests do not overlap, subscriptions are restored on reconnect/revocation rather than repeated on each poll, and connected customers use sockets with a 30-second REST reconciliation fallback. Worker navigation retains its private REST refresh. Older snapshot sequences cannot rewind a newer GPS marker; destination objects remain stable while only the ETA clock ticks. Generic dashboard refresh updates only an existing service row's changed status through the service API instead of requesting a protected generic enquiry endpoint.

Fresh usable GPS plus explicit consent is required for instant acceptance/resume. Sequence, device time, accuracy, speed, publisher-key hash and tracking-version checks fence stale publishers. Default GPS/heartbeat are 5/15 seconds; route refresh 60 seconds with meaningful deviation after a minimum 30 seconds. Shared Redis concurrency and circuit limits bound OSRM calls. TTL is 120 seconds, stale 30 seconds, offline 90 seconds. Remaining duration and expected clock time derive from the latest OSRM calculation; reliable zero speed pauses countdown. Speed uses metres/second × 3.6. Missing/stale GPS and routing failures remove a misleading live ETA. Last successful route is explicitly labelled stale.

## 16. Customer listings

All, Pending, Accepted, On the Way, Arrived, Completed, Cancelled and Rejected filters use actual participant-scoped counts. Search, fixed 12-record pages and active-first sorting run on the backend. Cards use names/work, descriptions, actual dates and compact tracking summaries. Only eligible actions appear. URL state preserves search/filter/page context.

## 17. Timestamps

Requested/accepted/en-route/arrived/completed/cancelled/rejected dates use actual saved fields. Missing future events receive no invented timestamps. Pending elapsed time uses the server clock offset. Cancellation identifies its real actor/reason/date; completion duration is labelled from acceptance to completion. Displayed service times use Asia/Kolkata. Internal versions and trusted timestamps reconcile out-of-order events.

## 18. Worker dashboard

Assigned requests include safe pending information; private address/contact becomes available after acceptance. Active service shows customer/work/address, own route and destination, tracking indication, stop/resume, on-the-way/arrived, cancellation and OTP entry. The worker never receives the customer's completion code. Public profile/discovery shows actual skills/experience/rating/service area and availability, with Busy while an instant service is active. No invented pre-acceptance arrival estimate is shown.

## 19. Cancellation

Either participant can cancel before completion, with confirmation and reason. The row lock atomically saves actor/date/reason, revokes OTP/publishing, clears temporary location/routes and releases worker availability. Durable notice/email and realtime lifecycle updates inform the other participant. Terminal and old publisher checks prevent delayed GPS/routes from reopening a request. Cancellation grants no new review and introduces no charges/refunds.

## 20. Notifications/email

New requests, acceptance/rejection, relevant travel states, both-side cancellation, completion and review availability reuse persisted workspace events and leased retryable service delivery records. New emails/notices use readable participant/work/status/date content, no technical references, OTP or GPS. SMTP failure does not roll back a completed transaction. Deterministic message IDs reduce duplicates; a crash after an SMTP acknowledgement but before database acknowledgement cannot guarantee exactly-once delivery. Real mailbox receipt remains unverified; browser test SMTP is deliberately disabled.

## 21. OTP security

Six-digit codes derive from a cryptographically random nonce and protected HMAC secret bound to participants/service. No plaintext code is stored. Only the authenticated original requester can retrieve it; worker submission uses constant-time digest comparison, expiry, persisted failed-attempt limits, lockout and regeneration cooldown. Cancellation revokes it, completion consumes it atomically, and no bypass exists. Keep a stable secret across process restarts/instances; replacing it invalidates outstanding codes.

## 22. Reviews

Existing database uniqueness covers tenant/advertiser/reviewer. A qualifying OTP-completed service is required; pending/cancelled requests and worker peers cannot review. Repeated services, role changes or hidden reviews do not permit a second review. Public guests see published ratings/reviews. Write a Review renders only for eligible customers; submitted state replaces it and genuine aggregates update.

## 23. ID visibility

Human UI, notifications and emails use names and work descriptions rather than generated SWS references/UUIDs. IDs remain necessary in authenticated API URLs, database relations, version fences, secure links and deterministic mail identifiers; they are never authorization. Ordinary admin tables omit OTP/private GPS. Browser text checks cover request detail/history; backend tests inspect notification content.

## 24. New files

Recovery adds `compose.osrm.yaml`, `deploy/osrm-healthcheck.sh`, `scripts/osrm-runtime.mjs`, `scripts/osrm-pbf-bounds.py`, `scripts/sync-maplibre-worker.mjs`, `backend/src/skilled-services/routing-provider.ts`, `backend/tests/osrm-routing.test.ts`, `frontend/src/features/skilled-services/service-dates.tsx`, `.gitattributes` and this recovery/report documentation. Earlier service files and migration are preserved as part of the recovered feature. Temporary fixture scripts, test credentials, datasets and logs are not application deliverables or committed secrets.

## 25. Modified files

Changes are scoped to service routing/tracking/socket delivery/router/UI/contracts/tests; public worker/profile availability; targeted listing cache invalidation; root/frontend environment examples; Next configuration, npm dependency manifests/lock and ignore rules. API/implementation docs and README point to this report. The pre-existing large workspace move and unrelated modified files are not claimed as new recovery work. Existing actual `.env` files were not overwritten during recovery.

## 26. Local commands

Run from the repository root with Node >=22.13 and npm; Docker Desktop must be running. Existing PostgreSQL/Redis configuration must be available; do not reset populated databases.

```sh
npm ci
python -m pip install --target .runtime/osrm/tools osmium
node scripts/osrm-runtime.mjs prepare --region=chandigarh --activate
node scripts/osrm-runtime.mjs start
node scripts/osrm-runtime.mjs check --from=76.785,30.735 --to=76.795,30.745
npm run prisma:validate --workspace=backend
npm exec --workspace=backend -- prisma migrate deploy
npm run dev
```

Preparation creates a new version rather than overwriting the active dataset. It is unnecessary to repeat preparation when the existing validated dataset is selected. `npm run dev` starts the website on port 3000 and its separate Express backend; Next.js development compilation is expected. Production uses the build/start commands below. Do not use pnpm.

## 27. Required configuration

Set these through the deployment environment or intentionally edit the appropriate private environment file yourself. Examples contain no credentials:

```dotenv
SKILLED_WORKER_INSTANT_SERVICE_ENABLED=true
REDIS_URL=redis://127.0.0.1:6379
SERVICE_OTP_SECRET=<stable cryptographically random secret, minimum 32 characters>
ROUTING_PROVIDER=osrm
OSRM_BASE_URL=http://127.0.0.1:5000
OSRM_ROUTING_PROFILE=driving
OSRM_REQUEST_TIMEOUT_MS=5000
OSRM_MAX_CONCURRENCY=2
SKILLED_WORKER_GPS_INTERVAL_MS=5000
SKILLED_WORKER_HEARTBEAT_INTERVAL_MS=15000
SKILLED_WORKER_ROUTE_REFRESH_MS=60000
SKILLED_WORKER_TRACKING_STALE_MS=30000
SKILLED_WORKER_TRACKING_OFFLINE_MS=90000
SKILLED_WORKER_LOCATION_TTL_SECONDS=120
SKILLED_WORKER_OTP_EXPIRY_SECONDS=86400
SKILLED_WORKER_OTP_MAX_ATTEMPTS=5
NEXT_PUBLIC_MAP_PROVIDER=openfreemap
NEXT_PUBLIC_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
```

For same-origin production leave `NEXT_PUBLIC_WS_URL` empty; if explicitly configured use the actual authorized endpoint. Docker backend uses a private OSRM hostname instead of its own loopback. SMTP/session/database/origin settings reuse existing configuration. Public variables require a frontend rebuild. Generate the secret securely (for example `openssl rand -hex 32`), store it privately and do not paste it into logs. Feature availability stays safely off if required settings are missing.

## 28. VPS installation, updates and rollback

The checked-in PM2 configuration uses `/var/www/the-property-pillars`, API loopback 4301 and web loopback 3301 by default; configurable alternate ports are supported. Live VPS resources/TLS were not accessed. First inspect `free -h`, `df -h`, `nproc`, `docker stats --no-stream`, `docker ps`, `ss -ltnp` and `pm2 list`; preserve all running services and existing HTTPS configuration. Back up the database/environment and record the source commit and `.runtime/osrm/active.json` before changes.

```sh
cd /var/www/the-property-pillars
npm ci
python3 -m venv .runtime/osrm-tools
.runtime/osrm-tools/bin/pip install --target .runtime/osrm/tools osmium
OSRM_PYTHON=.runtime/osrm-tools/bin/python node scripts/osrm-runtime.mjs prepare --region=north-india
# Read the emitted new version; validate the candidate on an unused private port.
OSRM_DATA_DIR="$PWD/.runtime/osrm/<candidate-version>" OSRM_PORT=5001 docker compose -p tpp-osrm-verify -f compose.osrm.yaml up -d
OSRM_BASE_URL=http://127.0.0.1:5001 node scripts/osrm-runtime.mjs check --version=<candidate-version> --from=76.785,30.735 --to=76.795,30.745
# Also probe real destinations in each intended service region before selection.
docker compose -p tpp-osrm-verify -f compose.osrm.yaml down
node scripts/osrm-runtime.mjs select --version=<candidate-version>
node scripts/osrm-runtime.mjs start
node scripts/osrm-runtime.mjs check --from=76.785,30.735 --to=76.795,30.745
npm run prisma:validate --workspace=backend
npm exec --workspace=backend -- prisma migrate deploy
npm run build:backend
npm run build:frontend
node scripts/validate-next-build.mjs frontend/.next
pm2 startOrReload ecosystem.config.js --update-env
pm2 save
sudo nginx -t
```

Commands are a reviewable deployment procedure, not executed production actions. Substitute actual routing versions and approved resource limits. Production frontend always uses frontend/.next. Check the validation script's CLI against your checkout before running. Retain existing HTTPS and the `/api/v1/services/socket.io/` WebSocket Upgrade/Connection proxy; do not replace working TLS with an HTTP example. Do not expose OSRM or Redis publicly. Verify health, authorized WSS, mobile geolocation and normal website routes before considering deployment successful.

Rollback: select the recorded prior OSRM version and run `start`/`check`; rebuild a known compatible source commit with npm run build for web/API. Production frontend uses the fixed frontend/.next directory and builds automatically reload registered PM2 apps. Do not drop tables or reverse the additive migration to roll back UI/routing. Keep prior datasets until verification completes. No market seed/reset is needed for this feature. If RAM is insufficient, preprocess on a separate adequate machine using the same pinned image/profile, transfer the complete version directory/manifest, validate routes privately, then select it.

## 29. Resources

Local host: approximately 16 GiB RAM, about 2.2 GiB free at audit; Docker approximately 7.6 GiB/8 CPUs with unrelated services already present. Chandigarh preprocessing was limited to 2 CPUs/768 MiB; measured routing runtime was about 13 MiB for that small dataset. Northern Zone PBF was approximately 215 MB when inspected. Its preparation guard requires at least 5 GiB free RAM and 12 GiB free disk with a 4 GiB/2 CPU preprocessing cap; those are initial safeguards, not a benchmark guarantee. Measure candidate runtime memory and the whole VPS workload before promotion. Default routing container cap is 2 GiB and can require adjustment for a larger region. No unrelated service was stopped for this feature.

## 30. Automated results

Local results on 10 December 2026:

| Check | Actual result |
| --- | --- |
| Service lifecycle / real Redis / Socket.IO privacy, delayed-cache cancellation and internal-note access | 24/24 passed, no skips |
| Private OSRM provider including real regional route | 5/5 passed, no skips |
| Existing backend regression suite | 118 discovered, 93 passed, 25 optional integrations skipped, zero failures |
| Root production build | Backend passed; frontend passed compile, lint/type validation and all 488 static pages |
| Backend full TypeScript check, including tests | Passed after switching the delayed-cache test to Node's typed mock API |
| Completed Next build manifest validation | Passed |
| Targeted service frontend ESLint | Passed with no output |
| Prisma schema validation | Passed |
| Applied service migration SHA256 | `appliedMigrationUnchanged: true` |
| Direct private OSRM readiness/real route | Passed; 1,816 m / 166.1 raw seconds / 40 points |
| Normal development HTTP smoke | `/`, properties, materials, dealers, professionals, workers, projects, jobs, `/hi` and API readiness returned 200; `/en` returned 308 to `/` |
| Normal development map worker | Versioned module worker returned 200 with the expected SDK source |

The final backend rebuild and the frontend rebuild after the map/polling fixes also passed. The normal route smoke validates reachability, not every action in those unrelated modules. Test commands from the root:

```sh
npx cross-env RUN_SKILLED_SERVICE_INTEGRATION=1 node --conditions=development --import tsx --test backend/tests/skilled-services.test.ts
npx cross-env RUN_OSRM_INTEGRATION=1 node --conditions=development --import tsx --test backend/tests/osrm-routing.test.ts
# Load the intended root database before Prisma imports in existing standalone tests.
# Equivalent cross-platform shell: export the intended DATABASE_URL, then:
npm test --workspace=backend
npm run build
npm run typecheck --workspace=backend
npm run prisma:validate --workspace=backend
node scripts/validate-next-build.mjs frontend/.next
```

The first final lifecycle/provider attempts exceeded parent timeouts during slow imports on this memory-constrained machine. Parent budgets were raised to 600/300 seconds; assertions stayed intact and both suites then passed. The final expanded 24-test rerun took about 30 seconds overall. The full TypeScript check found a test-only assignment to the Redis client's readonly method; replacing it with Node's typed mock API fixed the diagnostic, and the full service suite passed again. A broad regression attempt used the stale backend-only 55432 database setting; rerunning with the root 55433 configuration passed without changing either `.env` file. Do not count skipped optional integrations as passed.

`npm audit --omit=dev` reports seven existing dependency advisories (six high, one moderate), in the Prisma/config/effect/deepmerge, Next/PostCSS and Zod chains. MapLibre adds no listed advisory in this result. No breaking forced Prisma/Next/Zod upgrade was attempted in this feature recovery. Dependency remediation remains a separate compatibility-verified task.

## 31. Browser results

Final full browser run passed (exit 0) on 10 December 2026. Separate authenticated customer, worker and admin contexts plus a public guest exercised:

- Manual address and real map-pin selection, a scrolling 390px request modal and persisted requests.
- Acceptance, actual private Socket.IO GPS frames, genuine private OSRM distance/duration/GeoJSON and a stable map canvas during updates.
- An actual Express process restart, automatic socket reconnect, durable service recovery, refreshed worker page and explicit fresh-GPS reauthorization.
- Version-matched same-origin MapLibre worker loading, real OpenFreeMap streets and the painted road route. The route capture contained 2,868 route-color pixels; visual inspection also confirmed streets and the route rather than DOM markers over a blank canvas.
- Customer cancellation, worker cancellation, cancellation actor/reason, native browser GPS permission denial leaving acceptance Pending, and Arrived stopping the travel watch.
- Requester-only OTP, successful completion, stopped GPS, one submitted review, public guest review visibility and no ineligible review form.
- Actual Cancelled (2) / Completed (1) history counts, no visible UUID/SWS references, admin monitoring without OTP access.
- Customer and worker layouts at 360, 390, 768, 1024 and 1440px without horizontal overflow; light and dark mobile captures; no browser runtime errors.

The browser used headless Chromium with actual Intel Iris Xe/D3D11 WebGL2. Coordinates came from Playwright's test-only native geolocation emulation, not a physical phone. Earlier attempts exposed intermittent emulated fresh-fix failures; the passing restart test resets the emulated sensor and refreshes the worker page before explicit authorization. It never bypasses application permission/freshness validation. Browser coordinates are not injected into production application code.

Testing used an isolated tenant, temporary OTP secret, Redis on loopback 56379, and disabled SMTP. A local same-origin HTTP/WebSocket reverse proxy joined Next production (3300) and Express (4000) on 3000, matching the existing production proxy architecture. The local Windows database URL had a test-process-only pool of three connections and 30-second connect/pool limits; actual environment files were unchanged. Expected transient 503s during the deliberate process restart, aborted tile requests during map/navigation cleanup, and rejected late pause requests after terminal revocation are not counted as browser runtime errors. Real SMTP recipient receipt and live VPS WSS are not established by this test.

## 32. Physical devices

Not verified on a physical phone. Simulated browser GPS is not physical-device proof. Field checks remain for real accuracy/speed, mobile permission prompts, poor networks, battery behavior and actual travel. Browser/device-reported GPS is not tamper-proof, and locked/suspended/closed browsers cannot guarantee native background tracking.

## 33. Screenshots

Final captures are in [skilled-service-screenshots](skilled-service-screenshots/):

- [Actual streets and OSRM road route](skilled-service-screenshots/osrm-road-route-1440.png).
- [Customer desktop](skilled-service-screenshots/osrm-customer-tracking-1440.png) and [390px](skilled-service-screenshots/osrm-customer-tracking-390.png).
- [Worker desktop](skilled-service-screenshots/osrm-worker-active-1440.png) and [390px](skilled-service-screenshots/osrm-worker-active-390.png).
- [Scrolling request modal](skilled-service-screenshots/osrm-request-modal-390.png).
- [Completed service and submitted review](skilled-service-screenshots/osrm-completed-review-1440.png).
- [Actual customer history](skilled-service-screenshots/osrm-customer-history-1440.png), [dark desktop history](skilled-service-screenshots/osrm-completed-dark-1440.png) and [dark mobile history](skilled-service-screenshots/osrm-completed-dark-390.png).
- [Admin monitoring](skilled-service-screenshots/osrm-admin-services-1440.png) and [public guest review](skilled-service-screenshots/osrm-public-review-390.png).

The customer/worker responsive captures include the brief route-recalculation/unavailable state after publisher reauthorization; the separate road-route capture verifies the subsequently painted route. Missing estimates/speed are deliberately labelled Unavailable rather than invented. The dark images show history after the completed and cancelled transactions. These contain only synthetic test accounts. Earlier `skilled-*` images and `osrm-browser-error-*` captures are historical/debug evidence, not final verification.

## 34. External configuration

Requires a stable private OTP secret, deployment Redis/SMTP/session/origin settings, a dataset validated for every intended service region and approved resource provisioning. No live VPS access or deployment was requested/performed. Real SMTP recipient receipt, physical-device GPS and production HTTPS/WSS remain external checks. The test secret is temporary and must not be used for normal accounts or production.

Normal `npm run dev` was restarted on `http://localhost:3000` with the existing private environment, separate Express API on 4000, and the generated SDK worker asset. Its capability probe reports `serviceAvailable: false`, `instantAvailable: false`, `routingProvider: osrm`; startup warns that its configured Redis adapter is unavailable. This is distinct from the explicitly configured isolated verification environment. The normal feature must be enabled with working Redis and a stable backend OTP secret/configuration; the temporary test secret was deleted. No live feature enablement is claimed for the unchanged normal environment. The locally prepared OSRM stays on private port 5000; the isolated test Redis used port 56379 rather than silently replacing the application's existing Redis setting.

## 35. Limitations

Driving only, no live traffic; Chandigarh-only tested coverage; third-party tile viewport requests; no guaranteed browser background GPS; device-reported location; no SMTP exactly-once guarantee across the acknowledgement crash window. A routing outage leaves the rest of the service workflow usable with an unavailable estimate. New review uniqueness preserves existing historical reviews rather than deleting/reconciling them destructively.

## 36. Remaining tasks and classification

| Classification | Scope |
| --- | --- |
| Implemented and verified locally | Private regional OSRM, real rendered MapLibre road geometry, roles/privacy, lifecycle/races, cancellation, OTP, review uniqueness, durable history, real socket delivery/reconnect, responsive/dark UI, production builds, schema and unchanged applied migration |
| Implemented but external verification pending | Physical-phone GPS/travel and battery behavior; production HTTPS/WSS, multi-instance operation and real mailbox receipt |
| Partially implemented | Broader Punjab/Haryana/Delhi regional deployment: preparation/update tooling exists, but only Chandigarh roads were prepared and verified locally |
| Requires user configuration | Stable private OTP secret, intended Redis/SMTP/session/origin environment, feature enablement and production region/resource provisioning as described in sections 27–29 |
| Failed | No remaining failed application assertions in the final service/provider/browser/regression/build checks; optional skipped suites and external checks are explicitly excluded from success claims |

No production-readiness claim is made. Existing environment files, unrelated services, user data and the applied migration were preserved. Synthetic verification fixtures are removed before normal development startup; screenshots remain for review. Production deployment and physical-device verification remain concrete follow-up work, not completed actions.
# Latest location flow

See [Location-scoped discovery](LOCATION_SCOPED_DISCOVERY.md) for the current postal-first city/state resolution, county/country header, repeated pickup address saves and homepage filters.

