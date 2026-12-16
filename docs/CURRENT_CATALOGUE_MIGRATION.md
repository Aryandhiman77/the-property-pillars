# Current catalogue → VPS

Prepared from the current local database on 16 December 2026. This is a data import package, not proof that an import has run on the VPS. No SSH host, username or server directory was found in the deployment files.

## Files to transfer together

- `backend/data/current-catalogue.json.gz` — current registered/sourced accounts, role profiles, their listings, category masters and specifications.
- `backend/data/current-catalogue.manifest.json` — counts and SHA-256 checksum.
- `backend/data/current-catalogue.assets.json.gz` — only referenced public images/videos and public profile photos.
- `backend/data/current-catalogue.assets.manifest.json` — asset checksum and missing-file report.
- The updated importer/exporter scripts and their normal application dependencies.

Snapshot: **506 profiles and 1,232 listings** (976 materials, 144 properties, 87 builder projects, 25 dealer directory records). Roles: 408 vendors, 69 builders and 29 dealers. The asset package contains 1,266 files, with no missing referenced local assets. External image URLs remain external and need network access on the destination.

Local rehearsal imported 505 profiles / 1,228 listings: one source profile and its four listings were skipped because its normalized contact belongs to another profile. The manifest identifies source contact conflicts by account ID, without changing their ownership. Destination conflicts may differ; always review the generated import report. A second import created zero duplicates and preserved destination edits.

The export omits accounts without a valid email/mobile or a listing; it never invents contacts. Some older property/project owners therefore do not qualify. It also excludes passwords, sessions, OTPs, enquiries, private addresses and protected documents. New accounts use the application's existing login/recovery flow; existing VPS passwords remain untouched.

Builder project fields and their classified media are included from the current project tables, rather than rebuilt only from the older card fields. The current source has no unit/phase/tower/configuration inventory. If such inventory is added later, the exporter stops and requests an adapter instead of silently omitting it.

## Regenerate from the source project root

```sh
node --env-file=.env --import tsx backend/scripts/export-marketplace-seed.mjs --include-registered
node --env-file=.env --import tsx backend/scripts/current-catalogue-assets.mjs --export
```

Export and media packages must come from the same run. Public tenant and upload paths come from the environment. Do not transfer the source `.env` to the VPS.

## Run from the VPS project root

Back up the destination database and upload directories first. Use the VPS's own `.env`, including `DATABASE_URL`, `PUBLIC_TENANT_ID` and `UPLOAD_ROOT`. Deploy the matching schema/code before importing. These commands preview by default:

```sh
node --env-file=.env --import tsx backend/scripts/seed-marketplace.mjs --file backend/data/current-catalogue.json.gz
node --env-file=.env --import tsx backend/scripts/current-catalogue-assets.mjs
```

After reviewing the preview:

```sh
node --env-file=.env --import tsx backend/scripts/seed-marketplace.mjs --file backend/data/current-catalogue.json.gz --apply
node --env-file=.env --import tsx backend/scripts/current-catalogue-assets.mjs --apply
```

Review the JSON report under `tmp/seed-reports/`. Errors cause a nonzero exit. Existing listing IDs are retained, avoiding duplicate listings. Existing VPS titles, statuses, featured flags and account passwords are preserved; missing profile fields can be enriched. Phone/email ownership conflicts are reported and skipped rather than reassigned. New records retain source publication status, including drafts. This import does not publish drafts or overwrite edits made on the VPS. Media writes are create-only; a different file already at the same path is reported as a conflict.

## Local isolated rehearsal

Set `CATALOGUE_REHEARSAL=1` and run:

```sh
node --env-file=.env --import tsx backend/scripts/rehearse-marketplace-seed.mjs
```

This creates a temporary local database, runs migrations, imports twice, checks counts/ownership and preservation of existing edits, then removes only that temporary database. It refuses a non-local database host.
