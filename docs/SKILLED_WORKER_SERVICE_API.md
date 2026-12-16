# Skilled worker services API

Base path: `/api/v1/skilled-worker-services`. Authentication uses the existing HTTP-only session cookie. All authenticated responses are private/no-store. The active account role and tenant are derived from the session, never request-supplied identity. Errors use the existing `{error:{code,message}}` envelope; successes use `{data:...}`. Shared response types are in `packages/contracts/src/skilled-services.ts`.

## Endpoints

| Method / suffix | Access / request |
| --- | --- |
| GET `/capabilities` | Public feature availability, GPS interval, stale/offline/TTL limits; no credentials or locations |
| POST `/` | Eligible customer; create body below; returns service snapshot, 201 (idempotent replay 200) |
| GET `/my-requests` | Customer history, `page`, `q`, `status`; 12 records per page |
| GET `/received-requests` | Assigned worker history, same pagination |
| GET `/:id` | Participant; admin receives a redacted operational snapshot |
| POST `/:id/accept` | Assigned worker, pending only; acceptance body below |
| POST `/:id/reject` | Assigned worker; `{reason}` |
| POST `/:id/en-route` | Assigned worker; accepted only |
| POST `/:id/arrived` | Assigned worker; accepted or en-route |
| POST `/:id/cancel` | Participant; pending/active only; `{reason}` |
| GET `/:id/tracking` | Original customer, active instant service only |
| GET `/:id/navigation` | Assigned worker's own navigation snapshot; never grants another worker or admin access |
| POST `/:id/tracking/resume` | Assigned worker; explicit consent, fresh GPS, new publisher key and transport mode |
| POST `/:id/tracking/pause` | Assigned worker; `{}` for explicit stop, or publisher fence below for page cleanup |
| GET `/:id/completion-otp` | Original customer only; `{available,code?,expiresAt,lockedUntil?}` |
| POST `/:id/completion-otp/regenerate` | Original customer, expired/exhausted OTP and cooldown/lockout satisfied |
| POST `/:id/complete` | Assigned worker; `{code:"six digits"}`; active only, repeated completed request is idempotent |
| POST `/:id/mode` | Original customer, pending only; `{mode,consent:true,latitude?,longitude?}`; explicit instant destination required |
| POST `/:id/review` | Original customer after OTP completion; `{stars:1..5,body:"10–2000 characters"}` |
| GET `/admin/summary` | Admin only; counts, pending mail, failed delivery count and latest 20 safe failure records |
| GET `/admin/requests` | Admin only, paginated redacted service list |
| GET `/admin/reviews` | Admin only, latest 50 worker reviews |
| PATCH `/admin/reviews/:id` | Admin; `{hidden:boolean,reason:"3–500 characters"}`, audit event retained |
| POST `/admin/deliveries/:id/retry` | Admin; failed tenant-owned delivery only, requeues delivery |

History filters: `ALL`, `ACTIVE`, or one lifecycle status. Lists return items, pagination, actual status counts and a trusted server timestamp. Active records sort first. Search and pagination remain tenant/participant scoped. Ordinary workspace update APIs cannot change a service-backed enquiry's lifecycle or content. Capabilities advertise only `DRIVE`, the configured heartbeat interval and operational feature availability. Admin summary also reports authorized tracking sessions and private OSRM health without exposing its hostname or coordinates.

## Create request

```json
{
  "workerId": "existing-worker-user-id",
  "idempotencyKey": "client-generated UUID",
  "mode": "INSTANT",
  "workType": "Repair kitchen wiring",
  "description": "Describe the work required, at least 10 characters.",
  "contactName": "Customer name",
  "contactPhone": "+country-code-and-number",
  "destinationAddress": "Complete service destination",
  "city": "City",
  "locality": "Locality",
  "landmark": "Optional landmark",
  "latitude": 0,
  "longitude": 0,
  "destinationConfirmed": true,
  "shareAddressConsent": true,
  "instructions": "Optional access instructions"
}
```

Coordinates above illustrate the JSON number type only: the UI must use the customer's confirmed map pin/manual coordinates, never default to zero. Required lengths: workType 3–150, description 10–4000, contactName 2–100, address 8–1000, city 2–120, locality 2–200. Optional landmark max 300 and instructions max 1500. International phone normalization uses the existing helper. Instant mode requires both coordinates, destination confirmation, sharing consent, configured feature, and current worker travel eligibility. Normal mode does not activate tracking.

The same idempotency UUID with different content returns a conflict. A second unresolved customer/worker/work-type request returns a conflict even with a different UUID. One active instant service per worker is enforced by a partial PostgreSQL unique index.

## Acceptance / publishing

Instant acceptance and resume body:

```ts
{
  consent: true,
  publisherKey: crypto.randomUUID(),
  transportMode: "DRIVE",
  initialFix: {
    latitude: number, longitude: number, accuracy: number,
    speed: number | null, heading: number | null,
    deviceAt: number, sequence: number
  }
}
```

Normal acceptance: `{consent:false}`. No GPS permission is requested for normal acceptance. Accuracy must be at most 100 m; timestamps must be fresh; coordinates, speed and heading are bounded. A usable initial fix is required before instant acceptance commits. The publishing UUID is hashed in PostgreSQL. Never send the customer's OTP through these APIs or Socket.IO.

Publisher fence: `{trackingId,trackingVersion,publisherKey}`. The worker snapshot returns the tracking ID/version to the assigned worker during an active service; no plaintext publisher key is returned by the server. A takeover increments the version, so an old page cannot publish or pause its replacement.

## Socket.IO

Namespace `/services`, HTTP upgrade path `/api/v1/services/socket.io/`, websocket transport only. Authenticate with the existing cookie and an allowed Origin. Production uses same-origin HTTPS/WSS; local HTTP uses the API's loopback port. No user/role identity in socket payloads is trusted.

Client events:

- `service:subscribe`, `service:unsubscribe`: `{serviceId}`. Only actual participants can subscribe. The subscribe acknowledgement includes the current authorized tracking or service snapshot.
- `service:location:update`: `{serviceId,trackingId,trackingVersion,publisherKey,fix}`. Auth, worker assignment, consent, current travel, active status, database session, publishing version, sequence/timestamp and Redis rate limit are checked every update.
- `service:tracking:heartbeat`: publisher fence plus serviceId. A heartbeat never refreshes an old GPS point's lifetime.

Acknowledgements use `{ok:true,data}` or `{ok:false,error:{code,status,message}}`. Server events: `service:request:created`, `service:request:accepted`, `service:request:rejected`, `service:status:updated`, `service:location:updated`, `service:eta:updated`, `service:tracking:paused`, `service:tracking:resumed`, `service:tracking:offline`, `service:request:cancelled`, `service:request:completed`, `service:review:available`, `notification:new`.

Rooms are assigned server-side: `user:{id}` for the authenticated user's notifications, `service:{id}` for participant subscriptions, `service:{id}:customer` for the original customer's exact live GPS/ETA. Admin does not join private tracking rooms. Lifecycle messages carry serviceId, reference, version and trusted serverTimestamp. Location messages also carry sequence/deviceAt/receivedAt. No OTP is broadcast. Terminal transitions remove tracking rooms and fence all late updates.

Clients resync authoritative REST snapshots and notifications after reconnect; Socket.IO delivery is not durable storage. The Redis adapter does not provide connection state recovery. Session expiry is rechecked per event and every 15 seconds; logout revokes publishing.

## Response privacy / status rules

The explicit service DTO includes reference, mode, status/version, worker/requester identity, category/work/description, dates, city/locality, permitted actions, cancellation, review eligibility and history. Exact destination/contact is available to its customer and the assigned worker only while relevant and accepted; pending workers and operational admins receive no precise destination. Tracking endpoints never return OTP. OTP endpoints return 404 for non-requesters. Terminal snapshots omit precise addresses/live coordinates and disable tracking/OTP controls.

References/IDs remain internal API identifiers, URLs and coordination keys. Cards, headings, ordinary admin rows, notification text and email content use human names and requested work rather than technical references.

## Routing response

Instant routing uses the private OSRM MLD driving dataset. `route` contains `distanceMeters`, `etaSeconds` (rounded up from OSRM seconds), `estimatedArrivalAt`, `calculatedAt`, `lastSuccessfulAt`, `routingStatus`, `routingMode: "DRIVE"` and `geometry: {type:"LineString",coordinates:[longitude,latitude][]}`. No encoded Google polyline is returned. The tracking snapshot also supplies `routingStatus`, optional `routingReason` (`NO_ROUTE` or `UNAVAILABLE`) and `lastSuccessfulRouteAt`. Missing/outage routes never receive a fabricated duration or straight-line ETA. OSRM estimates exclude live traffic.

The configured refresh defaults to 60 seconds; meaningful deviation can trigger recalculation after 30 seconds. Redis coordinates concurrency, duplicate suppression and circuit protection across API instances. Late provider results are discarded after service/tracking-version changes or substantial newer movement. Reaching ARRIVED stops travel sharing; OTP completion remains mandatory.

`PENDING → ACCEPTED / REJECTED / CANCELLED`; `ACCEPTED → EN_ROUTE / ARRIVED / CANCELLED / COMPLETED`; `EN_ROUTE → ARRIVED / CANCELLED / COMPLETED`; `ARRIVED → CANCELLED / COMPLETED`. Completion requires the assigned worker to verify the original customer's OTP. Terminal states cannot reopen. Typical errors: 400 invalid payload, 401 missing session, 403 unauthorized publishing, 404 unavailable/private resource, 409 conflict/replay, 422 unusable GPS, 429 rate/cooldown limit, 503 unconfigured/unavailable dependency.
