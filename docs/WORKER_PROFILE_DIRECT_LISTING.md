# Worker profile direct listing

Implemented 12 December 2026 (Asia/Kolkata).

The skilled-worker profile uses **List my profile**. Complete, saved profiles are checked through the configured Gemini provider for adult content in their public profile text and account photo, then published directly as AVAILABLE or BUSY. No administrator approval or listing payment is required. The worker compatibility route `/profiles/me/submit` delegates to the same flow; other roles retain their existing submission workflow.

`POST /api/v1/profiles/me/list` takes the saved revision. Provider calls run outside the write transaction. The transaction locks the account and worker record, rechecks completeness/revision/content, records the approved content hash and check time, synchronizes the public record and writes a publication audit event. Suspended, archived and restricted records cannot be relisted through this action. Provider failures, unsafe/unreadable content and stale checks do not publish the profile. Login/contact numbers and map coordinates are excluded from the Gemini payload. A pending, unverified replacement number cannot substitute for the saved account number.

Public-content edits invalidate publication until checked again. Numeric rate edits retain content approval and the availability derived from active services. As explicitly approved by the owner, listed workers can accept normal enquiries and service requests without manual identity verification. Existing suspension checks, GPS consent, one-active-job constraint and OTP completion rules remain. Automated adult-content approval does not award an identity-verification badge.

Publication is free now. `listWorkerProfile` is the centralized boundary for a future subscription/entitlement gate; no monthly prices, payments or expiry rules were added. Existing published legacy records are not bulk-scanned or migrated automatically; when their saved content needs publication again, they use this content-check flow.

The UI blocks listing with unsaved account/role changes, disables fields while checking, shows provider errors and retry, and retains a disabled **Profile listed** state after success/reload.

Verification: frontend/backend typechecks and targeted frontend lint; 18 automated moderation, publication, concurrency, visibility and booking checks; live Gemini checks with generic demo text and a generated non-sexual test image; real browser listing of an isolated demo worker, including error/retry, disabled/unsaved states and 360/390/768/1440px layouts. No real user profile was published during testing. Synthetic records/files were cleaned after verification. The pre-existing local Redis dependency for realtime tracking was not changed.
