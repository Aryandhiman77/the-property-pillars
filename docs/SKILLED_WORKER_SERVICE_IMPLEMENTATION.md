# Skilled worker service implementation

Current stack and verification: [Free maps recovery report](SKILLED_SERVICE_OPEN_MAPS_REPORT.md). The audit below describes the original starting point; MapLibre/OpenFreeMap/private OSRM now replace the original Google routing decision.

## Audit (9 December 2026)

The repository uses Next.js 15 / React 19, a separate Express 5 API, PostgreSQL and Prisma 6, rather than NestJS. Authentication uses HTTP-only cookies, signed tokens and revocable database sessions. The active session role must match the user's current role. Worker registration and editing use DomainProfile and WorkerProfile; willingness to travel maps to WorkerProfile.travel.

Enquiries use WorkspaceItem (SERVICE_INQUIRIES); notifications and history use WorkspaceEvent and WorkspaceNotificationRead. PropertyEnquiryEmail is an enquiry-specific durable mail queue, with shared SMTP transport in registration-email.service.ts. AdvertiserReview already enforces one review per advertiser/reviewer/tenant. Existing reviews must remain intact. Maps currently use static embeds and Mapbox geocoding. There is no existing Socket.IO, Redis or live Routes infrastructure.

All roles use the existing dashboard. PM2 runs one API fork and one Next process. Checked-in Nginx examples use API 4301 / web 3301 for the main domain, and 4000 / 3000 for the secondary domain. Live server configuration will not be changed automatically.

## Internal plan

1. Extend existing enquiries with typed service details, tracking consent/session fencing, constraints and a durable notification/mail outbox. Keep live GPS in expiring Redis keys only.
2. Implement participant authorization, atomic lifecycle transitions, idempotency, active-worker uniqueness, requester-only completion OTP, cancellation, travel setting changes and existing-review integration. Protect against generic status API bypasses.
3. Attach authenticated Socket.IO to the existing server with Redis adapter, private subscriptions, revalidation, short-lived GPS, route throttling and safe unavailable states.
4. Integrate request controls, dashboard cards, customer tracking and mobile worker controls using the existing theme, session, notification and review systems.
5. Add deployment configuration and documentation; execute authorization, concurrency, OTP, cancellation, privacy, sockets and responsive browser tests. Report missing external credentials and unexecuted checks explicitly.

## Provider references

- https://socket.io/docs/v4/redis-adapter/
- MapLibre GL JS, OpenFreeMap Liberty and the pinned official OSRM MLD runtime documented in the recovery report.

Final implementation, verification, screenshots and rollout instructions: [Free maps recovery report](SKILLED_SERVICE_OPEN_MAPS_REPORT.md). The earlier [service report](SKILLED_WORKER_SERVICE_REPORT.md) is historical. Endpoint and event contracts: [API documentation](SKILLED_WORKER_SERVICE_API.md).
