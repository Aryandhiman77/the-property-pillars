# Local live tracking

Live arrival tracking uses Redis for short-lived worker positions, fencing, route caches and private realtime messaging. A configured URL without a running Redis server produces `TRACKING_UNAVAILABLE`.

Run `npm run tracking:local` to start the project's local tracking cache. When `SKILLED_WORKER_INSTANT_SERVICE_ENABLED=true`, `npm run dev` and `npm run dev:backend` now ensure that a loopback Redis endpoint is responding before launching the API. An existing healthy service is reused. Remote Redis endpoints are not started or changed by this helper.

Configuration stays in the existing environment files:

```dotenv
SKILLED_WORKER_INSTANT_SERVICE_ENABLED=true
REDIS_URL=redis://127.0.0.1:56379
# Retain the existing SERVICE_OTP_SECRET; do not rotate it for a restart.
```

On Windows, the helper uses a portable Redis binary under `tmp/local-redis/bin` or a custom `TPP_REDIS_BIN` executable/directory. If absent, it downloads the pinned archive and verifies its SHA-256 before extraction. `npm run tracking:local:setup` performs this installation separately. On Linux/macOS, install `redis-server` or configure `TPP_REDIS_BIN`.

The local helper binds only to `127.0.0.1`, disables disk persistence and limits cache memory to 128 MiB with `noeviction`. Database enquiries and history retain their existing persistence. A password in the configured Redis URL is applied to the local server. The helper writes logs/configuration under the ignored `tmp/local-redis` directory and starts a hidden background process. It does not register a Windows service or require Docker Desktop. Portable Redis is a local development fallback; deployments continue using their existing managed/self-hosted Redis service.

Binary source: [redis-windows/redis-windows, release 8.12.2](https://github.com/redis-windows/redis-windows/releases/tag/8.12.2), `Redis-8.12.2-Windows-x64-cygwin.zip`.

Verified archive SHA-256:

```text
964c49e2798e28d72cf5cc52e044f607d3c84f17278365005512307a3130e70d
```

The backend shares one connection attempt across concurrent callers, waits for an open-but-reconnecting connection to become ready, and clears failed attempts so subsequent requests can recover. It continues reporting real outages instead of replacing private live GPS data with simulated positions.

## Confirmed worker starting pin

The worker's **Accept Request** action opens a pinnable map. It acquires a high-accuracy device position once and fetches the selected pin's address through the existing reverse-address endpoint. Tapping or dragging the pin fetches the address for that new point; map panning keeps the selected coordinate fixed. The worker can correct the address if necessary. **Use my location** confirms the pin/address and accepts the request. Closing the modal leaves the request pending. This per-service confirmation does not add another address-book entry or change the permanent profile address.

The server validates one confirmed starting source, preserves its immutable snapshot in `acceptanceLocation`, and retains the one-active-service lock. A confirmed map pin uses source `PIN` and appears immediately in authorized customer/worker tracking without fabricated GPS accuracy, device timestamps or an arrival OTP. It grants no browser a live publishing key. The existing owned/revision-checked saved-address API remains supported for compatibility, but the acceptance UI uses the map directly. Privacy revocation and terminal service checks still fence both sources.

Road routing is suppressed before **Start this service**. Starting moves the service to On the Way, calculates a route from the confirmed pin while awaiting GPS, and starts the session-bound stream. Fresh GPS then replaces the static starting pin automatically. Standard-accuracy watching and fresh reads every two seconds send actual sensor positions over Socket.IO, with an authenticated HTTP fallback. One trailing queue retains the latest position if a send is still pending; device timestamps are never synthesized. No database migration is required for this flow.

Participant markers render profile photos when present and use labelled fallbacks otherwise. When their projected locations are close or identical, icons separate using display-only pixel offsets with connectors to the real pins. Map movement and zoom recalculate that layout; neither stored coordinates nor routing/arrival calculations are changed. Arrival-code updates preserve the current map pin while fresh snapshots reconcile, while actual privacy revocation still clears it immediately.

## Approximate live GPS

The customer service workspace shares the worker dashboard's progress, map, distance, details and activity layout, with customer-only completion-code/review cards instead of worker actions. ETA and speed are not rendered in either service dashboard or their request-list summaries. Before GPS starts, the map shows the explicitly labelled saved starting pin. Authorized active tracking snapshots also retain a separate `startingOrigin` during first-fix acquisition, so reloading after Start does not make the marker disappear. A valid live point takes precedence immediately. Terminal or revoked tracking never exposes that fallback pin; customer views do not render worker internal notes.

Live sharing accepts fresh, finite device coordinates with their actual positive accuracy, including readings such as ±500 m. Accuracy is not a publication gate; the former tracking accuracy limit is retained only for configuration compatibility. The actual uncertainty is rendered around the worker pin. Active service tracking uses `enableHighAccuracy: false`, `maximumAge: 0`, and a seven-second acquisition timeout for prompt standard fixes. Address pickup retains its separate high-accuracy policy. Abrupt provider or DevTools Sensors corrections update the position, without inventing a speed from the jump.

This does not loosen saved/private destination precision: the existing `SKILLED_WORKER_GPS_MAX_ACCURACY_METERS` policy remains independent. Stale or invalid observations still fail. The resume editor displays the measured position and permits selecting a map pin even when GPS is unavailable. A manually selected pin uses `selectedPin`, never an invented GPS fix, and stores a version-fenced nested `trackingPin` without changing the original acceptance address. Customers see `SELECTED_PIN`, no fabricated speed/accuracy, and a real road route with a static driving-duration estimate. Restarting GPS rotates authority again and replaces manual pin mode.

## Background tabs and reconnection

An authorized GPS publisher lives in the marketplace session scope, so switching dashboard views or hiding the tab does not stop its watcher. Temporary Socket.IO disconnections retain tracking authority and reconnect automatically with the same session/version/key fences. The publishing credential is stored under the current auth-session ID, without coordinates; a page reload recovers that service automatically. A browser Web Lock prevents duplicate publishers across tabs. Recovery is allowed only under the original session-bound start consent. Logout, an account/session change, explicit API revocation, cancellation and OTP completion stop private publication. Arrival alone keeps tracking active. The worker UI exposes neither manual pause/resume nor pin-edit controls after starting. Page closure does not issue a misleading pause request.

Browser/OS suspension can delay JavaScript and GPS even while a tab is open. Stale/offline labels and received times remain truthful; web code cannot guarantee uninterrupted background GPS on a suspended device. No hidden-tab event is interpreted as consent withdrawal.

Verification: real Redis PING, TTL read/write/delete, concurrent initial connections, pub/sub and reconnect; running-API saved-pin enquiry/worker acceptance and private GPS publication use isolated synthetic test accounts. These do not validate physical-device GPS accuracy or production routing/SMTP delivery.

## Arrival radius and customer completion OTP

The destination has a separate gold arrival area, default **300 m**, configurable with `SKILLED_WORKER_ARRIVAL_RADIUS_METERS` (25–1000). The teal circle around a worker remains the device's reported GPS uncertainty. An instant booking does not expose or issue a completion OTP on acceptance. A valid fresh GPS update inside the destination area releases it. The reported GPS uncertainty must also be no larger than the arrival radius; coarse points still render, but do not falsely confirm arrival. A saved address or manually selected static pin alone never triggers it.

Under the existing worker/service transaction locks, arrival evidence is saved alongside the original acceptance snapshot, a fresh OTP is generated, and one customer-only `service:completion-code:ready` email job/notification is queued. Repeated GPS updates do not queue more arrival emails. The OTP is fetched automatically by the customer's page. No OTP is stored in event metadata or published through sockets, and the worker's service response cannot reveal it. Email delivery resolves the current unexpired code at send time and suppresses it after cancellation, completion, use or expiry; normal retry behavior remains in place. Real SMTP inbox delivery was not exercised in the synthetic tests.

Arrival detection itself keeps the accepted/en-route service and routing active. Marking an instant request arrived requires the arrival evidence, and completing it still requires the customer's valid OTP. Normal bookings and pre-existing requests already marked arrived retain their completion flow. The customer should share the code only after the requested work has finished.

## Verification of the automatic start flow

### Manual coordinates for local testing

**Test worker location** is shown below the worker map only when both the runtime and the configured `.env` `NODE_ENV` are `development`. The root `.env` takes precedence over `backend/.env`; absent/production configuration disables the controls even under `npm run dev`. Next exports only the resulting public boolean. Restart the app after changing this mode. Production builds always suppress testing.

Latitude/longitude prefill from the currently displayed worker pin and remain editable while new device samples arrive. Start the service, enter coordinates and choose **Update test location**. A development-only authenticated publisher sends those coordinates immediately and every two seconds while device GPS is suspended, so a real sensor sample cannot overwrite the test pin. **Use device GPS** restores the actual watcher. Manual mode is held only in the current page session; a reload returns to device GPS.

Under the same environment gate, the customer map shows read-only **Buyer destination coordinates** from this service's saved destination, with a copy action. These are the actual destination/arrival-circle coordinates, independent of the worker's moving pin. Displaying/copying them does not change the address or destination.

The `/tracking/test-location` endpoint requires the assigned worker's existing tracking ID/version/key and rejects requests unless both configured and runtime modes permit testing. Both participant maps label these points **Test location** and do not display fabricated GPS uncertainty. Simulated arrival can exercise the 300 m customer OTP flow locally, but its stored arrival evidence is explicitly `TEST` and cannot authorize arrival in production. Cancellation/completion clears the testing mode with the normal stream. Browser verification covered prefill, editing while GPS changes, both socket updates, repeated manual changes, invalid/unauthorized submissions, simulated OTP, mobile layout and returning to actual GPS.

`frontend/tests/location-stream.test.ts` covers stationary acquisition, sensor changes during a slow send, network retry and permission restoration. Backend tests cover consent/start metadata, 300 m arrival boundaries and customer-only OTP/email access. An isolated real Chromium run also verified one Start action, native sensor changes, 35 seconds of fresh stationary provider samples, temporary network loss, full reload without repeating consent, local road routing, automatic customer OTP plus one queued email, cancellation/completion cleanup, and 320/390 px layouts. The DevTools location override must emit provider updates during a stationary test: holding its last override constant does not manufacture a fresh device sample. These tests do not prove physical GPS precision, locked-phone/background delivery or SMTP inbox receipt.
