# Production live service configuration

The Property Pillar uses its own loopback Redis instance on **127.0.0.1:6380**, separate from the VPS's other applications. `scripts/enable-vps-live.py --apply` creates only the labelled `tpp-live-redis` and `tpp-osrm` containers, limits their resources, checks the uploaded public routing source checksum, configures the private environment and adds the websocket upgrade to the existing `thepropertypillar.com` nginx vhost. Run it only from the intended VPS checkout. Secrets remain in private server files under `.deployment/live` / `.env`; do not commit those files.

Redis holds ephemeral positions, locks, route caches and pub/sub. Enquiries and service history stay in PostgreSQL. The completion secret is generated only when absent and must be retained across releases. Arrival radius is 300 metres. Normal production GPS rules, participant authentication, one active service and customer-only completion OTP remain enforced.

The currently supplied road dataset covers **Ambala–Chandigarh–Panchkula** (bbox `76.55,30.1,77.1,30.9`). Live GPS can be shared elsewhere, but road routing outside this extract requires an additional dataset; the application does not fabricate a route or call a paid Google SDK.

## Administrator account switching

`ADMIN_ACCOUNT_SWITCH_ENABLED=true` enables a password-gated website switcher. `ADMIN_ACCOUNT_SWITCH_ACCOUNTS` is a JSON array with at most seven exact `{email, role}` entries. Account details are unavailable before administrator authentication. The configured managed administrator is used by default; when exactly one active password-based administrator exists, it can also be resolved automatically. The dialog supports an explicit admin email/username.

Unlocking signs in the administrator and creates a separate HttpOnly, Secure, SameSite=Strict grant with a **20-minute token lifetime**. Both the grant and current database administrator identity are validated before switching. Only the administrator's own account and the configured role accounts are allowed. Target passwords are never exposed or altered. Locking or logging out revokes the grant. The development `/__uat` account bypass stays disabled in production.

`backend/scripts/ensure-switch-test-accounts.mjs` previews the seven configured accounts; `--apply` creates only missing accounts with random strong password hashes. Existing roles/passwords are preserved, and conflicts are reported. Test accounts are not automatically published as advertiser profiles.

## Professional contact workflow

Published professionals with a phone show a masked number. A signed-in viewer's reveal creates one deduplicated enquiry, dashboard notification and queued email containing the viewer's callback number. A guest first completes the enquiry and mobile OTP login, then the same contact-reveal transaction creates the enquiry and returns the phone. The requirement text is retained; it does not create a second lead. The contact dialog remains mounted through OTP completion. A signed-in viewer without a callback phone must verify one before revealing the professional's number.

**SMS delivery is pending provider setup.** The owner chose to deploy the remaining changes without Twilio credentials. Production never displays a development code or bypasses OTP verification. Normal verified users can still view contacts, and logged-in enquiry/service tracking flows are independent of new mobile-registration SMS delivery.
