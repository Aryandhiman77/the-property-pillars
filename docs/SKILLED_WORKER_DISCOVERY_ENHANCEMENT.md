# Skilled worker discovery enhancement — 12 December 2026

## Source audit

Branch `main`; no staged changes. The existing working tree contains the frontend/backend move, hundreds of unrelated edits and untracked files. These are preserved. Stack verified from source: Next.js 15/React 19, Express 5, Prisma/PostgreSQL, Socket.IO, Redis, MapLibre/OpenFreeMap, private OSRM.

Reuse the existing `SkilledWorkerService` extension of `WorkspaceItem`, `WorkspaceEvent` contact/history records, notification inbox and service delivery outbox, signed session cookies, participant authorization, OTP, review uniqueness and active-worker lock. No replacement account, enquiry, tracking or dashboard models are needed.

Gaps found: worker cards differ from the supplied references; generic contact reveal creates a separate enquiry; instant request creation only deduplicates by service text; no batched customer-specific card state; client GPS policy differs between profile and service; no consented account-level private latest location; public worker profile/business metadata exposes precise profile coordinates; discovery lacks server-side proximity/radius filtering and homepage reuse; recommendations missing from service details.

Existing lifecycle, private tracking rooms, route generation, timestamp/count dashboards, cancellation, OTP and one-review-per-worker must be retained and regression-tested. The global location provider currently requests GPS on page load and does not remember explicit city selections; fix both.

## Infrastructure audit

The configured Docker Linux engine was unavailable at the first audit. Existing prepared Chandigarh OSRM datasets remain under `.runtime/osrm`; do not delete or rebuild them. Verify the existing engine and active dataset before starting any routing preparation. Real-device GPS testing requires a physical device and is not equivalent to browser-emulated GPS.

Implementation and verification results will be appended as work completes. This document is not a production-readiness claim.

## Implementation

The supplied horizontal and vertical references now share `WorkerCard` and `WorkerContactActions`: circular account photograph/fallback, work-purpose badge, genuine verification, actual rate/basis, About Me, service area, approximate distance, masked phone, Show, Call and Hire. Descriptions clamp without changing the stored text. Desktop list cards use photo/content/actions columns; narrow screens use the grid arrangement. Actions stay at the bottom, with reduced-motion support. No reference-image names, rates, reviews or distances are seeded into production data.

Homepage, public worker profiles, legacy listing-detail actions, nearby and similar sections use this shared contact workflow. `HomeRail` supplies touch scrolling, previous/next controls and navigation restoration. Similar recommendations match the existing trade; nearby recommendations omit the assigned worker and alternatives already shown in Similar. Empty recommendations are hidden.

Discovery is paginated in PostgreSQL, including name/trade/skill search, location, radius, travel, availability, experience, rate/currency and rating filters. Public distance uses stored city/service-area centroids, never a worker's profile pin or live GPS. Unknown distances stay absent; a matching centroid is labelled “Same service area”. No per-card OSRM calls are made. Public worker profile maps no longer serialize precise worker profile coordinates or pin URLs.

`POST /skilled-worker-services/contact` handles Hire, Call and Show Number. It enforces eligible active roles, published worker/contact permissions, destination confirmation, location policy and one unresolved customer–worker request. PostgreSQL worker-row locks plus the new partial unique index prevent concurrent duplicates. Existing unresolved legacy services are reused without deleting history. Separate `SKILLED_SERVICE_CONTACT` events preserve interaction source/time; retries with the same key do not append another interaction. Contact events are excluded from the notification inbox. One initial notification/email outbox job is created. Call records intent; it never claims a call was answered. A visible authorized `tel:` link remains available if an asynchronous dialer launch is blocked.

Phone values only enter private client state after an authorized contact response. Public data contains a masked number/availability flag. Existing phone-reveal endpoints delegate worker reveals to the unified workflow and require service confirmation when no unresolved enquiry exists. Dismissal, viewing a card and logging in do not create an enquiry. Login remembers the intended worker/action temporarily and requires intentional form confirmation afterwards.

Customer-specific card states are fetched in batches (up to 100), scoped to the requester and sent with private/no-store headers. Shared client state, the existing private Socket.IO user rooms, reconnect/focus recovery and bounded polling synchronize mounted cards. Accepted cards provide an independent stretched service link; Call/Show/profile controls remain separate interactive elements. Road ETA summaries use authorized cached route data only, never private coordinate fields or public status. Stale estimates disappear; zero countdown does not change lifecycle status.

The shared bounded GPS watcher requests high accuracy, `maximumAge: 0`, a 20-second acquisition window and configurable quality thresholds. Customer device observations and selected destinations remain separate. An adjusted pin is MANUAL, not a verified GPS observation. Poor fixes remain labelled candidates; denied GPS requires retry or an explicitly chosen normal enquiry. Closing the form aborts the watcher. Instant acceptance obtains a fresh worker observation and explicit tracking consent. Existing active-service locking, OTP, cancellation and tracking fences remain in place.

Consented remembered locations live in the existing User record as one expiring private snapshot. They do not overwrite `profileLocation`, worker registered address or public service area. Own-account profile preview and discovery controls can use/forget the snapshot. Expired snapshots are omitted and removed on read and by the hourly delivery-worker sweep. The global selector no longer requests GPS automatically on page load, remembers explicit city choices and is not overwritten by an unrelated service destination.

Service details reuse existing authorized tracking/map, lifecycle controls and reviews. Added worker facts/rate, contact source/history, a timestamped progress panel, completion-code copy action, and nearby/similar carousels. Worker/requester dashboards retain saved counts, pending durations, state filters, cancellation actor/reason/date and internal notes. Notifications use human-readable enquiry/acceptance headings and the existing durable retry outbox.

## Database and endpoints

Additive migration `20261212100000_worker_discovery_contact_workflow` was applied to the existing local PostgreSQL database, without a reset. Added User.privateLocation; service contact-workflow/source, customer/acceptance snapshots and destination source; a partial unresolved-contact unique index and requester/worker lookup index. Older applied migrations remain unchanged. Existing OTP/review uniqueness and worker active-booking constraints remain authoritative.

Public discovery: `GET /api/v1/public/workers` (bounded carousel array) and `/search` (paged result), with `q`, `trade`, selected city/country or origin coordinates, `radius`, `travel`, `availability`, `experience`, `rating`, `minPrice`, `maxPrice`, `currency`, `sort`, `page`, `limit`, `exclude` and compatibility `item`.

Private operations reuse `/api/v1/skilled-worker-services`: `POST /contact`; `GET /worker-states?workers=...`; `GET/PUT/DELETE /private-location`; existing create/detail/list/accept/reject/progress/cancel/tracking/OTP/review routes remain. Existing worker contact-reveal and account-contact routes are compatibility adapters. `/api/v1/locations/nearest` resolves a coarse city from the bundled catalogue and avoids a compulsory external geocoder.

Existing Socket.IO namespace `/services`, path `/api/v1/services/socket.io`, authenticated user/service rooms and service events are reused. No new public GPS broadcast, WebSocket server or parallel enquiry system was added.

## Local setup and configuration

Current local services: PostgreSQL 55433; dedicated service Redis 56379; private OSRM 5000; frontend 3000; backend 4000. Existing Docker Desktop and the prepared Chandigarh OSRM dataset were reused, without deleting datasets, volumes or unrelated containers. The dedicated Redis container was restarted. A missing persistent local `SERVICE_OTP_SECRET` was securely generated in ignored backend/.env; its value is not recorded here. The local Redis URL was corrected to the dedicated container. Production requires its own private, authenticated Redis deployment and persistent OTP secret.

```powershell
npm install
npm run prisma:generate --workspace backend
npm exec --workspace backend -- prisma migrate deploy
npm run build:shared
npm run dev
```

Required instant-service settings: `SERVICE_OTP_SECRET`, `REDIS_URL`, `SKILLED_WORKER_INSTANT_SERVICE_ENABLED=true`, private `OSRM_BASE_URL`; existing SMTP settings for real mail. New defaults: `SKILLED_WORKER_GPS_TARGET_ACCURACY_METERS=20`, `SKILLED_WORKER_GPS_MAX_ACCURACY_METERS=50`, `SKILLED_WORKER_GPS_MAX_AGE_MS=60000`, `SKILLED_WORKER_PRIVATE_LOCATION_DAYS=30`. Existing GPS transmission, route refresh, stale/offline, cache TTL and OTP settings are retained. No paid mapping SDK or subscription is introduced.

## Verification

- Database-backed discovery/contact suite: **6 tests passed**. Includes server-side filters/privacy, forbidden roles, GPS confirmation, concurrent action reuse, one initial inbox/email delivery, private consent/forget, normal acceptance and OTP release.
- Existing Redis/Socket.IO/OSRM lifecycle suite: **30 tests passed**, with real local Redis and the configured private routing server. Includes participant-only GPS, replay/session fences, cancellation/completion races, OTP expiry/attempts, one-review restriction, durable SMTP failure handling and internal-note privacy. The development delivery worker was paused during isolated outbox tests to avoid consuming their jobs.
- Client GPS/profile-completion unit suite: **8 tests passed**. Covers fresh high-accuracy options, rejected stale fixes, poor-fix handling, synchronous provider errors, watcher cleanup/abort and completion-field navigation regressions.
- Existing worker profile/publication/moderation suite: **18 tests passed**. Legacy pre-migration enquiries remain actionable; new unconfirmed generic worker enquiries are rejected. Public-profile regression expectations now explicitly prohibit exact private pins.
- Full **npm test exited 0**: backend **93 passed, 28 skipped, 0 failed** (121 total); shared package test commands contain no tests. The opt-in service, publication and discovery integration suites above were run separately; skipped cases in the general suite are not claimed as executed.
- Backend source/test type check passed. Targeted frontend ESLint passed with **0 errors and 0 warnings**. The final complete shared/backend/frontend production build **exited 0**, including the narrow-card CSS adjustment and 488 generated static pages.
- Browser end-to-end run passed in independent customer and worker sessions: list/grid cards, masked number, dismissal, one Show/Call enquiry, requester-only state, acceptance over the real private WebSocket, tracking authorization, recommendations, OTP completion, cleared terminal tracking, one review and homepage slider controls. Browser GPS was simulated.
- Browser widths **320, 360, 390, 430, 768, 1024 and 1440 px** passed horizontal-overflow checks. Loaded account-image and fallback states were checked. Global city change retained work-purpose and list-view filters. Anonymous contact opened the existing login flow and its mobile OTP option, without creating an enquiry. The anonymous visual fixture reused a captured synthetic public-listing response because that isolated tenant is not the site's default public tenant; authenticated and API authorization checks used the real backend.
- Active desktop/mobile tracking screenshots used a separate, explicitly arranged synthetic service, real Redis and a MapLibre canvas. That service was cancelled after capture. Narrow carousel cards move the price below the identity when needed, preventing names from breaking into isolated characters.
- Physical-device GPS, locked-screen/background behavior, real recipient email receipt and production deployment remain **verification pending / require external environment**. Browser-emulated GPS must not be described as physical-device verification.

## Requested 36-point completion record

Statuses apply to the local implementation and evidence described above. They do not assert physical-device or production verification.

| # | Requested item | Classification and result |
|---|---|---|
| 1 | Existing implementation audit | **Implemented and verified.** Next/Express separation, authentication, models, routing, delivery, dirty tree and prepared datasets audited before changes. |
| 2 | Previously completed functionality reused | **Implemented and verified.** Existing enquiry extension, active-worker locks, Socket.IO, Redis, OSRM, OTP, reviews, notifications and dashboards retained. |
| 3 | Missing functionality | **Implemented and verified.** Discovery, shared cards, unified contact, private location and batched requester state added. |
| 4 | List View card | **Implemented and verified.** Horizontal image/content/actions arrangement with genuine data, reference styling and mobile fallback. |
| 5 | Grid View card | **Implemented and verified.** Circular account image, rate, About Me, service area, masked phone and separate actions; narrow-container layout tested. |
| 6 | Homepage slider | **Implemented and verified.** Shared grid cards in the existing HomeRail, touch scrolling and tested next control. |
| 7 | Location-based discovery | **Implemented and verified.** Server pagination, filters, relevance/location/proximity/availability/travel/rating/experience ranking; coarse public-centroid distance. Unknown distance remains absent. |
| 8 | Unified Hire/Call/Show | **Implemented and verified.** All three use confirmed contact workflow. Guest authentication preserves intent and does not auto-submit. Call intent is not represented as an answered call. |
| 9 | Duplicate prevention | **Implemented and verified.** Worker-row lock, retry key and partial unique index; unresolved customer-worker request reused across work-text/action changes. |
| 10 | Customer GPS | **Implemented and verified locally; physical-device verification pending.** High accuracy, no cached fix, bounded acquisition, explicit consent and separate manual destination. |
| 11 | Worker GPS | **Implemented and verified locally; physical-device verification pending.** Fresh acceptance observation, active-service consent, authorized publishing and travel-off checks. |
| 12 | Global private location | **Implemented and verified.** One consented expiring User snapshot; own-account preview/use/forget; permanent/public address unchanged. Explicit manual search locations are preserved. |
| 13 | Public location privacy | **Implemented and verified.** Public discovery/profile omit exact worker coordinates and saved Maps link. Private request/tracking data remains participant-authorized. |
| 14 | Real-time card state | **Implemented and verified.** Batched private requester state, version guards, shared socket, focus/reconnect recovery and bounded polling. Accepted link and independent controls coexist. |
| 15 | Customer/worker dashboards | **Implemented and verified.** Existing saved counts, timestamps, filters, internal notes, busy lock and service actions reused; richer details and contact history added. |
| 16 | Notifications/email | **Implemented and verified for inbox/outbox and mocked SMTP; real delivery requires external configuration/verification.** One initial delivery, human-readable messages and durable retry retained. |
| 17 | Service Details | **Implemented and verified.** Heading/breadcrumb, worker facts, rate, progress dates, contact history, completion code and management controls. |
| 18 | Live map/routes | **Implemented and verified locally.** Free MapLibre/OpenFreeMap with private OSRM, actual route geometry, stale/offline handling and participant fences. Wider regional coverage requires configuration. |
| 19 | Nearby workers | **Implemented and verified.** Shared cards ranked by service area, assigned/similar workers excluded server-side; empty section hidden. |
| 20 | Similar workers | **Implemented and verified.** Real trade-matched alternatives, assigned worker excluded and shared actions/state. |
| 21 | Cancellation | **Implemented and verified.** Both participants, actor/reason/date, race handling, immediate tracking revocation and notifications. |
| 22 | OTP completion | **Implemented and verified.** Requester-only reveal/copy, server verification, expiry/attempt limits/regeneration, atomic release of worker and tracking. |
| 23 | Reviews | **Implemented and verified.** Completed eligible requester only; one review per customer-worker, public result and existing self/peer-role restrictions retained. |
| 24 | New files | **Implemented and verified.** Listed below, including additive migration and tests. |
| 25 | Modified files | **Implemented and verified.** Listed below; unrelated dirty work preserved. |
| 26 | Migration/indexes | **Implemented and verified.** Applied additively to local PostgreSQL; no reset or edited old migration. |
| 27 | APIs | **Implemented and verified.** Discovery, unified contact, private location/state and compatibility guards described above. |
| 28 | WebSocket events | **Implemented and verified.** Existing authenticated `/services` namespace/user/service rooms reused; real two-browser acceptance update tested. |
| 29 | Environment | **Implemented and verified locally.** Dedicated Redis, existing OSRM, persistent local OTP secret and configurable quality/retention; no secret included here. Production settings require configuration. |
| 30 | Setup | **Implemented and verified locally.** npm workspaces and existing dev runner retained; frontend 3000/backend 4000. |
| 31 | Automated tests | **Implemented and verified.** 6 discovery/contact, 30 real-stack lifecycle, 18 publication/profile, 8 client checks; general npm suite 93 passed/28 skipped. Counts overlap; they are not a unique-test total. |
| 32 | Browser tests | **Implemented and verified.** Independent sessions, seven widths, real acceptance event, full service lifecycle and separate location/login checks. |
| 33 | Physical GPS | **Implemented but verification pending.** No physical device, outdoor test, locked-screen or background-location test available. |
| 34 | Screenshots | **Implemented and verified.** Eight synthetic-data desktop/mobile screenshots linked below. |
| 35 | Known limitations | **Partially implemented / external verification required.** Regional routing coverage, browser background suspension, physical GPS and real mail delivery are detailed below. |
| 36 | Remaining blockers | **Requires external configuration.** Production routing coverage, deployment/session origins, SMTP delivery checks and physical-device verification. No production-readiness claim. |

## Files added

- `backend/prisma/migrations/20261212100000_worker_discovery_contact_workflow/migration.sql`
- `backend/src/skilled-services/{discovery,worker-contact,private-location,card-estimates}.ts`
- `backend/src/scripts/backfill-worker-discovery.ts`
- `backend/tests/worker-discovery-contact.test.ts`
- `frontend/src/features/skilled-services/{gps,service-display}.ts`
- `frontend/src/features/skilled-services/{worker-contact-context,worker-contact-actions,worker-discovery,worker-filters,remembered-location}.tsx`
- `frontend/src/features/skilled-services/{worker-discovery,worker-filters}.module.css`
- `frontend/tests/service-gps.test.ts` and this report/screenshots.

Ignored `tmp/` runners arrange guarded synthetic fixtures and capture local evidence; they contain no production seed or account migration. Browser session-cookie fixture contents are cleared after cleanup.

## Existing files modified

- Backend: `prisma/schema.prisma`, `.env.example`, `src/config/env.ts`, `src/locations/router.ts`; `src/skilled-services/{service,router,delivery}.ts`; `src/profiles/{public,worker-listing}.ts`; `src/workspace/{router,contact-reveals,service-advertiser-profile,notifications}.ts`; `tests/{skilled-services,worker-profile}.test.ts`.
- Shared contracts: `packages/contracts/src/skilled-services.ts`.
- Frontend: `src/features/auth/marketplace-session.tsx`; `src/features/location/site-location.tsx`; `src/features/dashboard/{account-profile,notifications}.tsx`; `src/features/marketplace/{worker-card,advertiser-profile,listing-actions,result-filters,directory,listing-grid-skeleton}.tsx`, `directory-request.ts`, `worker-card.module.css`; `src/features/home/property-search-params.ts`; `src/features/skilled-services/{request-service,service-detail}.tsx`, `realtime.ts`, `services.module.css`; `src/app/[locale]/(marketplace)/page.tsx`.

Existing profile-completion smooth scrolling, top mobile completion panel and validation handling from the previous task remain in place and passed navigation regression checks.

## Review screenshots

All identities, contacts, reviews and GPS observations in these screenshots are synthetic verification fixtures, not new real vendor/worker data.

- [Desktop list card](screenshots/worker-discovery/worker-card-list.png)
- [Desktop grid card](screenshots/worker-discovery/worker-card-grid.png)
- [Mobile card](screenshots/worker-discovery/worker-card-mobile.png)
- [Active tracking desktop](screenshots/worker-discovery/worker-service-tracking-desktop.png)
- [Active tracking mobile](screenshots/worker-discovery/worker-service-tracking-mobile.png)
- [Narrow similar-worker carousel](screenshots/worker-discovery/worker-nearby-mobile.png)
- [Location and filter preservation](screenshots/worker-discovery/worker-location-filters-desktop.png)
- [Mobile OTP sign-in entry](screenshots/worker-discovery/worker-guest-login-mobile.png)

## Practical limits and deployment follow-up

The preserved local OSRM dataset covers Chandigarh; the real engine returned **1,816 metres / 167 seconds / 40 geometry points** for the integration route. These are provider results for that test route, not a real worker's trip or traffic prediction. Broader northern-India preparation remains separate; no existing prepared dataset, volume or container was deleted or rebuilt. Out-of-coverage/outage responses must continue to show unavailable estimates, never a fabricated straight-line road route.

The browser may suspend location publishing when backgrounded or locked; this implementation labels stale/offline data and does not promise continuous background tracking. Device permissions and physical GPS accuracy cannot be established by Playwright's simulated coordinates. Browser dialer launch is platform-dependent; a visible authorized `tel:` fallback remains.

The account's latest consented private location expires after the configured retention period (30 days by default); live raw points use the existing short Redis TTL (120 seconds by default). Initial customer/acceptance observations remain restricted service-history records; this change does not introduce automatic deletion of all historical service records. A production historical-data retention policy remains an operational decision.

Actual recipient email receipt was not tested. Delivery uniqueness, retries and failure handling were tested with controlled transports; real SMTP/provider credentials and inbox verification are required. Production must also configure private Redis/OSRM access, persistent OTP secret, HTTPS and trusted Socket.IO/cookie origins, and run migrations before deploying the code. Future paid profile plans are outside this enhancement and no billing integration was enabled.

The coarse-centroid backfill reads only existing published worker city/country/state metadata and uses optimistic concurrency. Local run: **0 updated / 0 unknown areas**; no real publication, identity, contact, address or price changed. For a configured deployment, run `node --import tsx backend/src/scripts/backfill-worker-discovery.ts` with the correct database environment after migration. Synthetic browser fixtures are removed at the end of verification.

Completion: final production build succeeded; eight review screenshots saved; isolated browser tenant and its session-cookie fixture cleaned. Existing npm development runner remains the local entry point. No production deployment, account seeding, subscription activation or paid mapping SDK activation was performed.
