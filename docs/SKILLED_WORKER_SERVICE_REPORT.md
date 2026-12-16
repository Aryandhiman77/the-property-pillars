# Skilled worker instant services — implementation and verification

Historical report. The approved MapLibre/OpenFreeMap/private OSRM implementation, current verification and deployment procedure are in [Free maps recovery report](SKILLED_SERVICE_OPEN_MAPS_REPORT.md). Google-specific setup below is superseded for instant service only.

Verification date: 9 December 2026. Implemented in the existing repository, without production deployment or a database reset. The normal English URL remains `/`; other locales retain their prefixes.

## 1. Existing architecture audit

The actual stack is Next.js 15 / React 19, **Express 5**, PostgreSQL and Prisma 6. It is not NestJS. Frontend and backend already have separate npm workspaces. Existing signed HTTP-only session cookies, revocable database sessions, active-role validation and tenant boundaries are reused.

Worker registration/editing uses DomainProfile and WorkerProfile. Travel availability is the existing `WorkerProfile.travel` field. Existing enquiries use WorkspaceItem, service enquiries use `SERVICE_INQUIRIES`, history/notifications use WorkspaceEvent plus WorkspaceNotificationRead, and reviews use AdvertiserReview. Existing SMTP transport is shared. The old enquiry mail queue is property-specific, so the service extension adds a transactional delivery outbox tied to existing notification events. No duplicate account, enquiry, notification inbox or review system was created.

Previous Maps features were static embeds/Mapbox geocoding; no live Socket.IO/Redis/Routes infrastructure existed. PM2 uses one API fork and one Next process. The repository's Nginx configurations target API/web 4301/3301 on the main domain and 4000/3000 on the secondary domain. Live VPS configuration was not accessed or modified.

## 2. Implementation summary

Added role-authorized service requests, normal/instant modes, strict lifecycle, availability-change handling, private live GPS, road ETA integration, cancellation, secure requester-only completion OTP, one review per customer/worker, persistent dashboard notifications, durable email retry, and admin monitoring/moderation. Existing normal enquiries remain available when instant services are unavailable. Missing external configuration produces an explicit unavailable state rather than simulated success.

The seven customer roles are BUYER, OWNER, DEALER, BUILDER, PROFESSIONAL, VENDOR and WHITE_COLLAR_SEEKER. ADMIN and BLUE_COLLAR_WORKER cannot create requests; self-service requests are rejected. Backend checks protect every object operation independently of the UI.

## 3. New files

- `backend/src/skilled-services/{service,security,runtime,tracking,route-deviation,socket,delivery,reviews,router}.ts`
- `frontend/src/features/skilled-services/{realtime,request-service,requests-dashboard,service-detail,service-map,tracking-view,worker-sharing}.tsx` (realtime is `.ts`) and `services.module.css`
- `packages/contracts/src/skilled-services.ts`
- `backend/tests/skilled-services.test.ts`
- `backend/prisma/migrations/20261209163000_skilled_worker_services/migration.sql`
- This report, `SKILLED_WORKER_SERVICE_IMPLEMENTATION.md`, `SKILLED_WORKER_SERVICE_API.md`, and `docs/skilled-service-screenshots/`

Temporary browser fixtures/scripts/logs are under the ignored `tmp` directory; synthetic tenant records and temporary runtime credentials are removed after verification.

## 4. Existing integration files changed

Backend integrations: `src/app.ts`, `src/server.ts`, `src/config/env.ts`, `src/services/session.service.ts`, `src/profiles/profile.ts`, workspace router/DTO/notification/advertiser-review/rating/public-profile modules, `prisma/schema.prisma`, and `package.json`. Existing profile form regression assertions were corrected to match the previously requested worker cover-photo removal and current Maps fields; no fields were reintroduced to satisfy stale tests.

Frontend integrations: dashboard app and notifications, public advertiser profile, `next.config.ts`, and `package.json`. Shared contracts index exports the new contracts. Root `.env.example`, package manifest/lockfile, compose Redis profile and both checked-in Nginx examples were updated. A local frontend `.env` override pointing to HTTPS localhost on the HTTP dev port was cleared; production credentials were not edited. Existing broad repository changes from earlier work were preserved.

## 5. Database schema

`SkilledWorkerService` is a one-to-one extension of the existing enquiry ID, with User/WorkerProfile foreign keys. It stores request reference, mode/status/version, participants, requested work, customer destination and consent, transport, lifecycle times, rejection/cancellation metadata, idempotency hash and OTP verification fields. Private address/contact is not copied into generic enquiry JSON.

`SkilledServiceTracking` stores the authorized database session, hashed publishing key, consent, status and version fence. It contains no worker GPS history. `SkilledServiceDelivery` references WorkspaceEvent, recipient and service, with unique event/recipient delivery, retry attempts, lease, sent/published/failure state. AdvertiserReview gains a qualifying service reference and moderation visibility while retaining the existing unique tenant/advertiser/reviewer constraint.

Request/status, worker/status, reference, outbox and review-reference indexes were added. Existing notification-read indexes are reused. PostgreSQL partial unique indexes enforce one active instant service per worker and one unresolved duplicate customer/worker/work-type request. Checks constrain lifecycle, mode and instant destination/consent.

## 6. Migration

Additive migration `20261209163000_skilled_worker_services` was applied successfully to the existing local database. No `migrate reset`, schema replacement, existing review removal or data reset was used. Existing custom project constraints were preserved. Existing duplicate advertiser/reviewer groups audited before migration: **0**. Prisma schema validation passed.

Use `npm exec --workspace=backend -- prisma migrate deploy` for reviewed deployment. Do not use development reset commands in production. Keep the new additive tables on rollback and disable the feature flag while restoring application code, rather than deleting service history.

## 7. REST API

Base `/api/v1/skilled-worker-services`: capabilities, create, my-requests, received-requests, participant detail, accept, reject, en-route, arrived, cancel, tracking, tracking pause/resume, completion OTP/reissue, complete, explicit mode change and review. Admin endpoints provide redacted history/counts, review visibility moderation and failed delivery retry. Lists are paginated and support lifecycle filters.

Full payloads, privacy, error codes and response contracts: [API documentation](SKILLED_WORKER_SERVICE_API.md). General-purpose workspace edits cannot bypass the service state machine. Tracking/OTP endpoints use private/no-store responses.

## 8. Socket.IO and authorization

Namespace `/services`, transport path `/api/v1/services/socket.io/`, websocket only. The existing cookie is checked at handshake; Origin must be allowed. Session validity is rechecked for events and periodically. Authentication/adapter configuration is installed before attaching the HTTP upgrade handler.

`user:{id}` carries that authenticated user's notifications. Participant subscriptions use `service:{id}`. Exact GPS/ETA is dispatched only to `service:{id}:customer` after validating the original requester. Admin monitoring cannot subscribe to GPS. Every publish checks assignment, active status, current travel, consent, publishing key/session/version, validated GPS, replay protection and Redis rate limits.

Server event contracts cover created/accepted/rejected/status/location/ETA/paused/resumed/offline/cancelled/completed/review availability and notification:new. Payloads include reference and state version/trusted time; GPS has sequence numbers. No OTP is broadcast. Reconnect fetches authoritative REST state and unread notifications. The Redis adapter supports multiple API instances; critical service/OTP/job state is in PostgreSQL, short-lived GPS and cross-process throttles are in Redis. No connection-state-recovery guarantee is assumed.

## 9. Persistent notification / email matrix

| Event | Recipient | Inbox + realtime | Email |
| --- | --- | --- | --- |
| Request created | Assigned worker | Yes | Yes |
| Accepted / rejected | Requester | Yes | Yes |
| En route / arrived | Requester | Yes | No |
| Customer cancellation | Worker | Yes | Yes |
| Worker cancellation | Requester | Yes | Yes |
| Completed | Both parties | Yes | Yes |
| Review submitted | Worker | Yes | No |
| Review becomes available | Requester | Yes | No |
| Travel setting / tracking availability changes | Involved parties | Yes | No |

Existing inbox/read state is reused. Events and outbox jobs are created in the lifecycle transaction; delivery happens after commit. PostgreSQL SKIP LOCKED leases avoid simultaneous job processing. Exponential retries, final failure state, deterministic Message-ID and admin requeue are implemented. Mail contains service reference/type and a secure dashboard link, no raw GPS/OTP. SMTP failures cannot roll back lifecycle changes.

SMTP connection/authentication was verified against the current configured transport without sending a real email. Tests use an explicit test mail transport to verify queuing/retries. Real recipient receipt/inbox placement remains externally unverified. SMTP itself cannot guarantee exactly-once delivery across a crash after server acceptance but before the database sent marker is committed; deterministic IDs and leases reduce duplicates.

## 10. Customer dashboards

Eligible existing dashboards contain **My Service Requests** with reference, actual worker photo/name, category, date, mode and colored status. Filters: All, Pending, Active, Completed, Cancelled and Rejected. URL-backed pagination survives detail navigation. Detail/Track/Cancel/Review actions follow server permissions; unchanged responses preserve existing state objects. Notifications and service updates refresh the relevant service state without reloading the whole website.

The detail page includes worker identity/contact-profile link, progress, destination, live tracking when authorized, secure OTP reveal/regeneration, cancellation and qualifying review. Completion and cancellation remove map/OTP/tracking controls. Public review text remains visible without authentication.

## 11. Worker dashboard

**Service Requests** shows pending/active/history with requester, description, coarse locality, dates and colored statuses. Pending cards provide Accept/Reject; exact address/contact is withheld until acceptance. Acceptance explains request-scoped location sharing and obtains explicit consent, transport method and a usable browser fix. Denial/unavailable GPS leaves instant acceptance pending.

Active mobile controls include navigation, En Route/Arrived, Cancel, independent Stop/Resume sharing, device takeover and OTP completion. On mobile, destination and service actions precede history/notes. Existing internal notes are reused. Terminal updates dismiss open confirmation dialogs, stop monitoring and clear in-memory completion/publishing state.

## 12. Admin dashboard

**Worker services** provides real status counts, paginated redacted requests/history, pending/failed delivery information, failure requeue controls and worker review moderation with an audit reason. It does not create requests, reveal completion OTPs or precise locations, or bypass completion verification. Failure records expose safe operational references, event names, attempts and timestamps rather than recipients' private contact/GPS.

## 13. Public profile

An eligible worker with Willing to Travel on shows **Instant Service Available**, Request Service and an explanation of tracking after acceptance. No worker GPS/speed/route is exposed publicly. Travel off preserves normal enquiry functionality. Restricted roles cannot initiate requests. Guests use the existing authentication flow; reviews are public and the review form renders only for a qualifying customer.

## 14. GPS / Google Maps / ETA

Browser `watchPosition` uses high accuracy and real device-reported values. Configurable ~5-second transmissions are rate-limited; insignificant movement is suppressed with a periodic refresh so a stationary worker does not appear stale. Heartbeats run every 12 seconds. Poor accuracy, denied permission, signal/network loss, hidden pages, logout, consent revocation and publisher takeover are handled explicitly. Only the latest fix/route is cached in expiring Redis keys (default 120 seconds); no permanent worker movement history is written to PostgreSQL.

Stale defaults to 30 seconds, offline 90 seconds. A stale timestamp is visible, expired points disappear, and paused/revoked/terminal tracking returns no live point. Late publishes and terminal transitions share the service lock; old device versions cannot dispatch new updates after completion/cancellation. Browser sessions cannot promise uninterrupted tracking on locked/backgrounded phones.

Google Maps JS maintains a map instance while markers/polyline update. Initial fit and a Recenter button avoid overriding manual map exploration. Server-side Routes API uses computeRoutes with duration/distance/encoded-polyline fields, selected transport and traffic-aware driving only. ETA comes from provider road duration, not straight-line distance. A Redis timestamp gate refreshes around 60 seconds, allows an earlier >150 m corridor deviation refresh after at least 30 seconds, and refreshes after explicit resume. Shared quota caps paid calls at 60/minute per tenant. A provider failure preserves authorized GPS and displays unavailable road ETA; the countdown is server-time-based and never negative.

Google keys were absent during browser verification: the map correctly showed an unavailable state. Provider success/traffic/transports were tested with an explicitly injected automated-test response, not a live Google call. No production fallback invents coordinates, route or ETA. References: [Google computeRoutes](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes), [Socket.IO Redis adapter](https://socket.io/docs/v4/redis-adapter/), [browser watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition).

## 15. Cancellation

Either participant can cancel pending/accepted/en-route/arrived service with a reason. Cancellation actor, reason and timestamp are separate stored fields and history is retained. The state machine atomically fences the publisher, clears live caches, invalidates OTP and queues notice/mail for the other participant. Cancelled records remain in both dashboards; no arrival map/countdown/OTP remains. Completion-versus-cancellation race tests permit only one terminal winner. Completed service cannot be cancelled/reopened.

## 16. OTP security

An accepted service receives a six-digit code derived using a cryptographic random nonce and an independent HMAC secret scoped to the service and participants; only nonce and keyed digest are stored. This permits requester-only retrieval after refresh without storing plaintext. Constant-time digest checking is used. The assigned worker receives no code from snapshots/events/mail and can complete only by submitting the customer's code.

Expiry defaults to 24 hours, configurable. Five wrong attempts default to a 15-minute lockout. Failed attempts commit to the database instead of rolling back with the HTTP error. Regeneration is requester-only after expiry/exhaustion and cooldown/lockout, and changes both nonce and numeric code. Completion atomically consumes the OTP, records history, stops tracking and queues notifications. Repeated successful completion is idempotent and cannot change terminal state. Rotate OTP secrets only with a plan for active service codes; keep the secret consistent across API instances/restarts.

## 17. Review uniqueness

Existing AdvertiserReview is reused. A review requires the original requester, the assigned worker, COMPLETED status and a consumed OTP. The database's existing tenant/advertiser/reviewer unique constraint permits one review per customer/worker pair, including concurrent attempts and later completed requests. A different worker can be reviewed after separate qualification. Self/worker/unrelated accounts cannot review without qualification. Hidden reviews remain recorded so moderation cannot reopen review eligibility. Public aggregates/counts filter hidden reviews consistently.

## 18. Required configuration

See root `.env.example`; no real keys were committed.

| Setting | Purpose / default |
| --- | --- |
| `SERVICE_OTP_SECRET` | Independent random secret, at least 32 characters, same across instances |
| `REDIS_URL` | Private Redis connection; authentication required for production |
| `REDIS_PASSWORD` | Opt-in compose Redis startup password |
| `SKILLED_WORKER_INSTANT_SERVICE_ENABLED` | False until dependencies and rollout checks are ready |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser Maps JS key, restricted by HTTP referrer/API |
| `GOOGLE_ROUTES_API_KEY` | Backend-only Routes key, API/IP restricted |
| `NEXT_PUBLIC_WS_URL` | Empty for production same origin; optional explicit socket origin |
| `SKILLED_WORKER_GPS_INTERVAL_MS` | 5000 |
| `SKILLED_WORKER_ROUTE_REFRESH_MS` | 60000 |
| `SKILLED_WORKER_TRACKING_STALE_MS` | 30000 |
| `SKILLED_WORKER_TRACKING_OFFLINE_MS` | 90000 |
| `SKILLED_WORKER_LOCATION_TTL_SECONDS` | 120 |
| `SKILLED_WORKER_OTP_EXPIRY_SECONDS` | 86400 |
| `SKILLED_WORKER_OTP_MAX_ATTEMPTS` | 5 |

Existing DATABASE_URL, JWT/session settings, allowed origins/site URL and SMTP settings are reused. Configure interval < stale threshold < offline threshold < location TTL. Client-facing keys need a frontend rebuild when changed. Server Routes/OTP/Redis credentials must never use NEXT_PUBLIC names. Missing keys do not take the rest of the website down.

## 19. Exact local setup

From PowerShell, with Node >=22.13 and npm:

```powershell
Set-Location 'C:\Users\HP\Desktop\aryan\property-pillars-current\the-property-pillars'
npm ci
npm run build:shared
npm exec --workspace=backend -- prisma migrate deploy
npm run prisma:validate --workspace backend
```

Keep the existing local database URL; do not replace its port with the sample URL. Set the feature configuration above in the existing local root `.env`, generating an independent secret in a password manager or a local secret generator. Set a private Redis password and matching URL, then:

```powershell
docker compose --profile instant-services up -d redis
npm run dev
```

Website: `http://localhost:3000`; API dev port 4000. Use HTTP loopback locally and HTTPS outside loopback for browser GPS. Leave NEXT_PUBLIC_WS_URL empty for the local API-port fallback, or point it to a working explicit endpoint. Do not point it to HTTPS localhost while the dev server is HTTP. A normal local server is restored after test fixtures are cleaned; root feature configuration is deliberately not enabled with temporary test secrets.

The integration suite has a safety guard for loopback PostgreSQL **55433** and isolated Redis **56379**, creates synthetic tenant-owned records, and cleans its own fixtures. With that local test infrastructure running:

```powershell
npx cross-env RUN_SKILLED_SERVICE_INTEGRATION=1 node --conditions=development --import tsx --test backend/tests/skilled-services.test.ts
```

It never resets the database or sends real email. Do not point this guarded local test suite at production or remove its safety guards.

## 20. Production rollout steps — prepared, not executed

The repository documents `/var/www/the-property-pillars` as the VPS checkout. Live TLS/Nginx/service credentials must be confirmed on the server before applying these steps. Back up PostgreSQL and preserve the active release/build pointer first. Add reviewed variables to existing protected environment configuration, initially keeping the instant feature off. Use private authenticated Redis; the compose service disables RDB/AOF because its data is temporary location state, while durable jobs are PostgreSQL-backed. Never publish Redis/database/internal API ports externally.

```bash
cd /var/www/the-property-pillars
node scripts/deploy-vps.mjs --plan
npm ci --include=dev
npm run build:shared
npm exec --workspace=backend -- prisma migrate deploy
npm run prisma:validate --workspace=backend
docker compose --profile instant-services up -d redis
export TPP_API_PORT=4301 TPP_WEB_PORT=3301
export API_PROXY_TARGET=http://127.0.0.1:4301
export NODE_ENV=production
export NEXT_BUILD_DIR=".next-release-$(date -u +%Y%m%d%H%M%S)"
npm run build
node scripts/validate-next-build.mjs "frontend/$NEXT_BUILD_DIR"
mkdir -p .deployment
printf '%s\n' "$NEXT_BUILD_DIR" > .deployment/active-web-build
pm2 startOrReload ecosystem.config.js --update-env
curl --fail http://127.0.0.1:4301/api/v1/health/ready
curl --fail http://127.0.0.1:3301/api/v1/skilled-worker-services/capabilities
pm2 save
```

The validation module is also imported by the deployment script; ensure the build succeeds before switching the build pointer. For the secondary host set API/web to 4000/3000 consistently. The existing deploy helper also runs marketplace seeding; the manual steps above intentionally do not seed unrelated data. No production command above has been run in this task.

Merge only the checked-in `/api/v1/services/socket.io/` location into the existing **HTTPS** virtual host, preserving live certificates and other locations. The example includes HTTP/1.1, Upgrade/Connection headers, proxy buffering off, 120-second timeouts and correct API upstream. Do not overwrite a live TLS virtual host with the repository's HTTP example. After review:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Then configure allowed HTTPS origins, provider keys/quotas and feature flag, reload the API with updated environment and run two real accounts on HTTPS. Verify requester-only tracking/OTP, a real road route/traffic ETA, pause/resume, restart reconnect, cancellation, completion/reviews and real mail receipt. Only then enable the feature for users. No sticky session is needed with the configured websocket-only transport; adding polling later would require revisiting load-balancer affinity.

## 21. Automated verification

- Dedicated real PostgreSQL + Redis + Socket.IO service suite: lifecycle/privacy/role/idempotency/concurrency/GPS/OTP/review/provider failure/outbox/regression coverage; final results recorded in the execution logs.
- Broader backend regression suite: **117 tests: 94 passed, 23 skipped, 0 failed**. Opt-in suites are skipped unless their explicit infrastructure flags are supplied; skipped tests are not claimed as passed.
- Backend production build, frontend production build, Prisma validation and frontend/backend TypeScript checks executed. Targeted frontend ESLint checks executed with no errors; final command results are recorded in the task handover.
- Existing general-enquiry regression, worker profile/city mapping and public-review aggregate tests passed. Prior locale/listing-state tests remain applicable; English route behavior is smoke-checked again after restoring normal dev mode.
- WebSocket dependencies were pinned to patched `ws` 8.23.1 on both server and Node client. Final production dependency audit reports **7 inherited advisories (6 high, 1 moderate)** in Prisma/config/effect/deepmerge, Zod and Next/PostCSS dependency chains. They are not silently force-upgraded to incompatible major versions. This is a separate production-hardening item.

Dedicated tests cover all seven allowed customer roles, restricted/admin/worker/guest/cross-account access, pending/admin privacy, generic edit bypass, travel changes, normal conversion consent, simultaneous acceptance, socket Origin/auth, private GPS and replay/staleness, publisher takeover/revocation, correct and incorrect/expired/regenerated OTPs, failed-attempt persistence, repeated/concurrent completion, cancellation/completion races, duplicate/later/different-worker reviews, public aggregates, route success/throttling/failure and durable SMTP retry. Automated route responses and geolocation coordinates are test-only fixtures.

## 22. Browser verification

Used two independent authenticated Chromium contexts (customer and worker), plus admin and guest contexts, against the real local API/PostgreSQL/Redis/Socket.IO. Verified creation, pending privacy, card acceptance, GPS publishing to the authorized customer, real API process restart/reconnect, authoritative snapshot recovery and explicit device reauthorization. Separate requests verified cancellation and successful OTP completion, watcher cleanup, one review, public guest visibility and redacted admin monitoring.

Responsive layouts were exercised at **360, 390, 768, 1024 and 1440 px**, with no horizontal overflow. The request modal scrolls. Desktop/mobile screenshots were captured and inspected; missing Google configuration is displayed truthfully. Light/dark mode was checked and the completion message contrast corrected. No browser runtime errors in the completed end-to-end run. Browser GPS used Playwright's explicit test device coordinates; this does not constitute physical-device GPS verification.

## 23. Known limitations

- Browser suspension, closed tabs, locked devices and denied permission interrupt GPS; the UI says so and requires active-page/explicit resume behavior.
- GPS is device-reported and cannot prove physical presence or prevent a modified client spoofing plausible coordinates.
- Redis restart loses temporary live points, not PostgreSQL service history; a fresh authorized GPS publish restores tracking.
- Live Google Maps/traffic/transports and real recipient mail receipt have not been verified. There is no fake provider fallback.
- SMTP has the acknowledged-after-send crash window described above; true provider-level exactly-once delivery is not guaranteed.
- Admin reviews show the latest 50 and failures the latest 20 with aggregate counts. Larger operational exports/filtering can be added separately; service history is paginated.
- Remaining inherited npm advisories and real VPS HTTPS/multi-instance infrastructure need a separate production verification gate.

## 24. Pending external configuration

Normal local root configuration currently has instant flag off and no service OTP secret, Redis URL, browser Maps key or backend Routes key. These values must be configured for real use; the temporary test values are not retained as deployment credentials. SMTP authentication works, but no real service email was sent. Google billing/API restrictions, TLS domain, Redis credentials/private network and physical-device permission/accuracy tests remain the owner's environment setup tasks.

## 25. Screenshots

Screenshots use synthetic test accounts/requests, not real customers, and intentionally show unavailable Maps where Google keys were absent.

- [Customer tracking — desktop](skilled-service-screenshots/customer-tracking-1440.png)
- [Customer tracking — mobile](skilled-service-screenshots/customer-tracking-390.png)
- [Worker active service — mobile](skilled-service-screenshots/worker-active-390.png)
- [Scrollable request form — mobile](skilled-service-screenshots/request-modal-390.png)
- [Completed review — desktop](skilled-service-screenshots/completed-review-1440.png)
- [Completed service — dark desktop](skilled-service-screenshots/completed-dark-1440.png)
- [Admin operational view](skilled-service-screenshots/admin-services-1440.png)
- [Public review — mobile](skilled-service-screenshots/public-review-390.png)

## 26. Readiness status

**Implemented and locally verified:** critical lifecycle, tenant/participant privacy, Redis/Socket.IO publishing, actual API restart reconnect, cancellation, OTP completion, review uniqueness/public visibility, durable notification/mail failure handling, responsive integration and additive migration.

**Implemented, external verification pending:** live Google map/road/traffic ETA, real recipient email receipt, physical-device GPS and production HTTPS/Nginx/Redis deployment.

**Requires environment configuration:** long-lived service OTP secret, authenticated private Redis, Maps/Routes keys and reviewed production origins/feature rollout. Default rollout remains disabled without these settings.

**Production status: not yet certified for production.** No live deployment was performed. Missing external verification/configuration and inherited dependency advisories are stated explicitly; executed local tests are not represented as a complete production acceptance test.
