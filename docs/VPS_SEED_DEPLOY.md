# VPS data seed and deployment

Run commands from the repository root, not from apps/api. Node.js 22.13+ is required; Node.js 24 works with the pinned pnpm version.

## After pushing locally and pulling on the VPS

The root .env must contain the VPS DATABASE_URL, JWT_SECRET and the existing PUBLIC_TENANT_ID. Keep production OTP/SMTP credentials in that private file. This command uses the VPS environment; it never imports local connection strings or authentication credentials.

    cd /var/www/the-property-pillars
    git pull
    node scripts/deploy-vps.mjs

If the VPS still uses Node.js 20, first run:

    source /root/.nvm/nvm.sh
    nvm install 24
    nvm use 24
    nvm alias default 24

The deployment command:

1. Installs the root pnpm workspace with the existing lockfile, including build dependencies, then builds the shared contracts needed by the seeder.
2. Generates Prisma Client and applies committed migrations using migrate deploy.
3. Checks the bundled city and nearby-place catalogues.
4. Seeds canonical India country/state/city options, then accounts, role profiles and their linked listings.
5. Builds the backend and frontend. The build-time API proxy points to the same port as PM2.
6. Switches PM2 to the successful frontend build and reloads the backend. Installs PM2 if missing.
7. Checks database readiness and Mumbai city responses directly on the backend, through Next.js and, when NEXT_PUBLIC_SITE_URL is HTTPS, through that public URL.
8. Saves the PM2 process list.

A failed install, migration, catalogue check, seed or build stops subsequent steps. Each frontend build uses a separate .next-release-* directory, so building does not replace files served by the currently running frontend. No database reset or table truncation is used. The seed works against the database configured on the VPS, including managed PostgreSQL hosts.

Default ports match ecosystem.config.js: API 4301, web 3301. Nginx must proxy /api/v1/ to the API and other requests to the web port. If your existing Nginx uses different upstream ports, retain those explicitly:

    TPP_API_PORT=4000 TPP_WEB_PORT=3000 node scripts/deploy-vps.mjs

Use the same values for subsequent deployments. .deployment/active-web-build records the successful build directory for later PM2 reloads. To register PM2 at boot, run pm2 startup once after the first successful deployment and execute any command it prints, then pm2 save.

## Data included in Git

- apps/api/data/marketplace-seed.json.gz: compressed JSON with sourced owner/dealer/builder profiles and listing records, plus the collected professional/vendor registrations.
- apps/api/data/marketplace-seed.manifest.json: counts, export date and SHA-256 checksum.
- apps/api/data/delivery-cities.json.gz: the existing GeoNames city catalogue.
- apps/api/data/nearby-places.json.gz: the existing nearby-place catalogue.

Commit the bundle and manifest together when pushing. The ignored seed-data directory and raw website scrape files are not required on the VPS. Images stay as URLs; the seed does not download image binaries. Local upload files, sessions, OTPs, password hashes, administrator credentials and enquiry records are excluded.

An account is eligible only with a real phone or email and at least one linked listing. Placeholder addresses such as example.invalid do not qualify. New York records are excluded. Existing draft project records remain drafts; already published listings and the eligible new materials/services retain their publication state. The seed does not invent missing prices, inventory, registration details or contact verification.

Existing account IDs, listing IDs, ownership, account status and contact uniqueness are checked. Conflicting records are skipped and reported; they are never attached to an unrelated account. Existing edited listings, moderation decisions, passwords and featured settings are preserved. Empty profile fields can be completed from the exported source. A repeat run creates no duplicate accounts, listings or services.

Within the export, duplicate records are consolidated only when role, business name, official website and a contact all match. The existing account with the stored contact is preferred. All of that business's listing records are retained, including their publisher contact references.

Reports, including skipped records and errors, are written privately under tmp/seed-reports/. Review them after deployment. Numbers in the manifest describe the export candidates; actual inserted counts can be lower when the VPS already contains records or a contact conflict exists.

## Preview or run only the seed

    npx --yes pnpm@11.10.0 --filter @the-property-pillar/api seed:preview
    npx --yes pnpm@11.10.0 --filter @the-property-pillar/api seed:marketplace

The preview validates the bundle without modifying the database; contact conflicts are determined during the transactional import. To inspect deployment commands without executing them:

    node scripts/deploy-vps.mjs --plan

## Refreshing the export locally

After collecting or updating sourced professional/material registrations:

    npx --yes pnpm@11.10.0 --filter @the-property-pillar/api seed:export

This exports seed-* accounts from the local database and reads seed-data/professionals-materials/registration.json. It does not export unrelated registered members or administrator records. Push the regenerated bundle and manifest.

Tests:

    npx --yes pnpm@11.10.0 --filter @the-property-pillar/api seed:test
    npx --yes pnpm@11.10.0 --filter @the-property-pillar/api seed:rehearsal

The rehearsal creates its own temporary local PostgreSQL database, applies migrations, imports twice, checks ownership and contact constraints, checks that existing edits survive, then removes only that temporary test database. It requires a local database role allowed to create databases.

## Cities troubleshooting

The city dropdown and suggestions use bundled GeoNames data; no Google API key is needed. Profile selectors additionally use canonical MasterItem records populated by this seed.

    curl -fsS 'http://127.0.0.1:4301/api/v1/locations/delivery-cities?country=IN&q=Mumbai'
    curl -fsS 'http://127.0.0.1:3301/api/v1/locations/delivery-cities?country=IN&q=Mumbai'
    curl -fsS 'https://thepropertypillar.com/api/v1/locations/delivery-cities?country=IN&q=Mumbai'

If the backend passes but the Next.js request fails, inspect API_PROXY_TARGET in the frontend build. It is compiled into Next.js rewrites; changing only the PM2 runtime variable does not rebuild those rewrites. If local requests pass but the public URL fails, inspect Nginx upstream ports and its error log. pm2 logs propertypillars-api --lines 80 and pm2 logs propertypillars-web --lines 80 show startup and request failures.

