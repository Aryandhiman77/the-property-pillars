# Professional listing cards

List and grid now share one professional card. It follows the supplied portrait layout: round account image, name/practice, category badge, experience and registration strip, short biography, location/distance, masked number/Show, Call and Book Consultation. List cards place the specialization at the top right and actions at the bottom right; grid cards stack the same content with aligned footers. Narrow screens, keyboard focus, reduced motion and dark colors are supported.

Cards read the current professional profile rather than using portfolio photos or inventing missing information. Phone disclosure uses the professional contact endpoint; consultation uses the existing professional enquiry flow. Public responses include only a masked phone and calculated distance, not the full number or saved coordinates.

Required profile data: account name/photo/mobile, Google Maps location, practice name, professional category, designation, service specialization, practice biography, experience, country/state/cities and locality. These feed profile completion and the step validation. RERA number is required when registered is selected. Cards label it **RERA Registered**; general profile approval does not establish separate RERA verification.

## Validation and local dependency

- Production frontend/backend builds, backend typecheck and targeted lint were checked.
- Six targeted tests passed; the database integration case was skipped during the original run while PostgreSQL was unavailable.
- Original workspace `npm test`: 92 passed, 29 skipped and 4 failed. All four failures were existing dealer/builder card tests querying the then-unavailable PostgreSQL database. That suite has not been rerun after recovery; no full-suite pass is claimed.
- Browser tests with isolated API fixtures cover both views, matching card heights, images, phone disclosure, consultation submission, dark mode and 320/390/768/1024/1440 px widths. No production fixture records were inserted.
- Screenshots: [professional cards](screenshots/professional-cards). Their sample names/content are test fixtures.

The migration `20261214120000_professional_card_fields` adds `serviceFocus`, `reraRegistered` and `reraNumber` to ProfessionalProfile. Prisma Client was regenerated. On 14 December 2026, the existing native PostgreSQL cluster at `tmp/seed-postgres-55433/data` was restarted on port 55433 and the migration applied successfully. Existing data was preserved. The frontend home page, backend health endpoint and live professional search endpoint all returned HTTP 200 afterward.

With PostgreSQL running, start the project from the repository root:

```powershell
npm run dev
```

Frontend development is on port 3000 and the API is on port 4000. Docker Desktop/WSL remains unavailable (`CreateVm/0x80072726`), so the Redis-backed live-tracking adapter is currently unavailable; normal frontend/API startup uses the existing native PostgreSQL cluster.
