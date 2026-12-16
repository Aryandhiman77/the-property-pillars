# ThePropertyPillar.com

Local application for the property, construction materials, finance,
professional services and workforce marketplace.

## Source of truth

Implementation decisions must follow, in this order:

1. `ThePropertyPillar_Master_Blueprint_v2_Updated (1) (1).md`
2. `PROJECT_EXPLANATION_HINGLISH.txt`
3. `UI_UX_PRODUCT_SPECIFICATION.md`, which expands the two source documents
   into forms, API contracts, statuses and panel behaviour.

## Architecture

- `frontend` uses Next.js 15, TypeScript, Tailwind, next-intl and Lucide. Routes live in `src/app` and features in `src/features`. Layout components and UI primitives are under `src/components`. The browser uses the Next.js `/api/v1` proxy so sessions stay on the same origin.
- `backend` uses Express 5, TypeScript, Zod and Prisma. Shared API infrastructure lives in `src/routes`, `controllers`, `services`, `schemas`, `middleware`, `helpers` and `utils`. Workspace policy, validation and transitions live in `src/workspace`.
- `packages/contracts` — shared roles, units, statuses and API types.
- `packages/config` — shared product and TypeScript configuration.
- PostgreSQL database name: `the-property-pillar`.

## Local setup

From the repository root, install once and start both applications:

```sh
npm install
npm run dev
```

The website runs at http://localhost:3000; the API uses `API_PORT` from `.env`
(4000 by default). PostgreSQL must be running at your configured `DATABASE_URL`.
Existing databases, environment files and uploads are kept when updating the app.
Use the database initialization commands below only for a new local setup.

Development runs the frontend and backend directly, without a shared-package
prebuild. Next.js still compiles pages when requested and updates them after edits.
Use `npm run dev:frontend` or `npm run dev:backend` to run just one application.
The development account picker at `/__uat` can use configured local accounts by
setting `LOCAL_ACCOUNT_SWITCH_ENABLED=true` in the ignored root `.env`. Account
credentials stay in ignored `tmp/account-switch.local.json` on the API server.
The picker uses normal sign-in sessions and is restricted to loopback development
requests; production keeps it disabled. With the flag off, the existing isolated
manual UAT service remains available through its original route.
Production builds remain available through `npm run build`, `npm run build:frontend`
and `npm run build:backend`. `npm ci` installs the committed `package-lock.json`.

Verification OTP previews follow `NODE_ENV` in the root `.env` (falling back to
`backend/.env`, then the process environment). With `NODE_ENV=development`, mobile
and email verification screens show the generated development code without sending
SMS/email, including when PM2 keeps the application runtime in production mode.
With `NODE_ENV=production`, verification codes are delivered through the configured
providers and are never included in verification responses. Reload the API after
changing this setting. This preview mode is explicitly for testing: it does not
prove ownership of the entered phone number or email address.

Use Node.js 22.13 or later, npm 10+, and PostgreSQL. On this Windows machine the
installed PostgreSQL binaries can start a project-local cluster on port 55432.
Set `TPP_POSTGRES_BIN` if your PostgreSQL binaries are in a different directory.

```powershell
npm install
npm run db:local
npm exec --workspace=@the-property-pillar/api -- prisma migrate deploy
npm run prisma:generate --workspace=@the-property-pillar/api
npm run dev
```

Use the root `.env` for API, database, website, Google OAuth, Razorpay and
SMTP settings. Copy `.env.example` if the root file is missing. The PostgreSQL
helper initializes data under `tmp/local-postgres` and creates `backend/.env`
if absent. Keep the root `DATABASE_URL` and `JWT_SECRET` blank to use those
generated local values. For Docker or an existing PostgreSQL server, set
`DATABASE_URL` for database `the-property-pillar` and a unique `JWT_SECRET`
of at least 32 characters. The included Docker database uses port 5432.
Stop the native cluster with `npm run db:local:stop`.

- [Homepage](http://localhost:3000/)
- [Role workspaces](http://localhost:3000/dashboard)
- [API liveness](http://127.0.0.1:4000/api/v1/health)
- [PostgreSQL readiness](http://127.0.0.1:4000/api/v1/health/ready)

Sign in with an email and password. Each account opens its assigned role
workspace. To provision one real account per role in the local PostgreSQL
database, run:

```powershell
npm run accounts:create-local --workspace=@the-property-pillar/api
```

The command saves the credentials to `tmp/panel-credentials.json`, which is
excluded from version control. It verifies existing accounts on repeat runs
and preserves their passwords. Public registration supports eight member
roles. Provision production administrators separately with the API's
`admin:create` command.

## Current features

Skilled Worker Instant Service uses MapLibre/OpenFreeMap and private self-hosted OSRM, with existing session authentication, Redis/Socket.IO tracking, cancellation, OTP completion and public reviews. Setup, coverage limits, verification and safe deployment commands are in the [free maps recovery report](docs/SKILLED_SERVICE_OPEN_MAPS_REPORT.md); [API contracts](docs/SKILLED_WORKER_SERVICE_API.md) document participant access. Enable only after configuring private Redis, a stable service OTP secret and the intended regional dataset. Existing property/profile map configuration is preserved.

The nine panels include listing review and publishing, saved properties and
inquiries, dealer profiles, material RFQs and quotes, professional profiles
and requests, job posting and applications, worker availability, builder
projects and campaign records, loan inquiries and grievances. Public search
reads published records and the loan page calculates estimated EMI.

Visitors can start marketplace tasks directly on the public site, including
[listing a property](http://localhost:3000/post-property),
[requesting material quotes](http://localhost:3000/materials/request-quote)
and [posting a job](http://localhost:3000/jobs/post). The [sign-in page](http://localhost:3000/login)
returns visitors to the same public form. Entered details are restored in the same browser tab.
The dashboard handles saved requests, reviews, status changes
and billing. See the [data-flow map](docs/DATA_FLOW_MAP.md) and
[verification report](docs/CURRENT_VERIFICATION.md) for the complete route list
and test results.

Google sign-in uses the same account and dashboard permissions as email sign-in.
See [Google sign-in setup](backend/README.md#google-sign-in) for the OAuth
credentials and the callback URI.

Plans & billing is available from each workspace. Admins manage role-specific property posting, featured property and featured profile plans there. The first two property submissions are free. Further submissions spend one unexpired credit, and a buyer becomes a dealer on the third submission. Saving drafts and updating a submitted property do not consume credits. Razorpay also handles INR checkout for legacy Dealer Pro, builder ad packages and featured jobs.
Captured payments issue downloadable GST invoice PDFs. Members see their
own payments and administrators see the records within their tenant.
Set the two Razorpay keys in the root `.env` and configure the GST issuer in `backend/data/billing.local.json`. Run `npm run plans:seed-local --workspace=@the-property-pillar/api` to install sample plans in a local marketplace. In manual UAT, `node scripts/manual-uat.cjs --seed-plans` installs the same examples in its isolated database.
[Razorpay setup](backend/README.md#razorpay-billing)

The broader blueprint also covers external OTP and message delivery, private
document storage, map providers and launch compliance. Those integrations have separate
configuration and implementation requirements.

Property and project photos, product images and dealer logos are uploaded as
WebP files with ownership and purpose metadata. `UPLOAD_ROOT` can override the
default root `uploads/` directory. Keep the files and metadata together on
persistent storage. The site asks the browser for location once
per session, resolves the area using BigDataCloud, and prioritizes public
results by area, city and state. Job addresses are resolved separately by PIN.

The material catalogue, RFQs and quotes share category and unit codes. Delivery
city options come from the bundled [GeoNames catalogue](backend/data/README.md).
Vendors see open requests that match the delivery city and category of an available
published product. On an existing database, run `npm run materials:backfill --workspace=@the-property-pillar/api`
to normalize known legacy values. Records with ambiguous cities can be updated in
their dashboard by selecting the correct city.

The [Lovable redesign prompt](LOVABLE_UI_PROMPT.txt) describes the public site,
all nine role workspaces, and the checkout and invoice screens.

## Production staging

See the [blueprint launch audit](docs/BLUEPRINT_LAUNCH_AUDIT.md) for verified
flows, launch blockers, and merchant/operator settings. The included
[Nginx site configuration](deploy/nginx/tpp.itsoftexpert.net.conf) forwards
web traffic to the PM2 Next server on 3000 and `/api/v1/` to Express on 4000.
For that topology, set `TRUST_PROXY=true` in production, set `CORS_ORIGINS`
and `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS origin, and retain uploads
in a persistent absolute `UPLOAD_ROOT`. Verify `/api/v1/health/ready`,
sign-in, an upload and one protected form through the HTTPS origin before
opening public traffic.

Property **Places nearby** uses the bundled GeoNames catalog and either the
listing's approximate map area or its city centre. To use an OpenStreetMap
Overpass provider, set `NEARBY_PLACES_OVERPASS_URL` in the API environment.
The GeoNames catalog supplies results when that provider is unavailable.

For Articles, run the Prisma migrations and set `GOOGLE_TRANSLATION_API_KEY`
to a server-side key restricted to the Cloud Translation API. Admins publish
the English source under **Dashboard → Website → Articles**. Translations use
the public language menu and are cached by article revision.

For live mobile verification, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`
and `TWILIO_MESSAGING_SERVICE_SID`. Configure the service sender and complete
any destination-country registration, including India DLT requirements for
domestic SMS. Local development on loopback displays the generated code in
the verification dialog. Test the live sender and the existing SMTP enquiry
outbox before launch.

## Validation

```powershell
npm run typecheck
npm run lint
npm run test
npm run build
```

The smoke test creates and moderates records. Run it against a separate
verification schema with its own account file to keep the handover workspace
clean. If you use a different port, include the smoke test origin in
`CORS_ORIGINS`. See [API setup](backend/README.md).

```powershell
$env:SMOKE_ALLOW_MUTATIONS = 'true'
npm run smoke:local http://127.0.0.1:4001 tmp/panel-credentials.verify.json
```

The free [shadcn/ui dashboard-01](https://ui.shadcn.com/blocks) starter was
downloaded and adapted for the workspace UI. Its [MIT license](frontend/SHADCN_LICENSE.md)
is included. Icons use [Lucide React](https://lucide.dev/guide/react).
The homepage photograph is by [Kayven on Unsplash](https://unsplash.com/photos/modern-white-building-with-tropical-plants-euISNpRMVT4).
