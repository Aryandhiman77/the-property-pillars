# Website location and the shared address book

Current behavior is documented in [Location-scoped discovery](LOCATION_SCOPED_DISCOVERY.md) (15 December 2026): every pickup is saved idempotently, distinct locations add non-default addresses, and approximate captures require map confirmation before service use. The original first-address-only behavior below is historical.

Updated 14 December 2026 (Asia/Kolkata).

The first website visit requests browser geolocation. All location acquisition paths request high accuracy and avoid cached fixes. Permission denial leaves manual address entry and the header location action available. High accuracy is a browser/device hint; the application preserves the reported accuracy.

GPS coordinates receive street/city/state/country/postal suggestions from the existing user-approved Photon lookup. Coordinates are preserved; reverse geocoding only supplies labels. If a postal code or country is unavailable, a compact prompt requests it before saving a location address. Postal codes are required; unknown values are never invented.

- A signed-in account receives its first default address through `POST /account/addresses/from-location`. The server derives its contact name/mobile from the active account. Street or landmark can remain incomplete at this stage.
- A guest location draft is stored under `tpp-guest-location-address-v2` in localStorage. It contains location/address suggestions, without account names or phone numbers. After login it can create the first account address; successful handling removes the guest draft. The current version excludes earlier coarse/mislabelled GPS drafts; see [GPS and label correction](LOCATION_ACCURACY_AND_LABELS.md).
- Initial creation locks the account and checks for existing addresses. Concurrent requests create one default. Later location pickups and guest imports do not replace an existing address.
- Every account role uses My addresses. The skilled-worker profile no longer repeats the Worker address/Work location form. Its default private address supplies the work coordinates and address, with profile revision and public-listing consistency preserved. Unsaved work/rate inputs are retained when address data refreshes.
- Address cards identify missing service details. Hiring with an incomplete address opens its editor and asks for the missing fields. Contact name/mobile, address line 1, landmark, city, country and postal code are checked before an enquiry can proceed. The backend checks the owned saved address too, so client-side validation cannot bypass this requirement.
- Address editing retains the OpenMaps pin editor, explicit Use this location confirmation, separate Google preview, and Edit location action. Camera panning does not change selected coordinates. No paid Google Maps SDK is enabled.

## Verification

- Local API integration: 8 passed, including concurrent first capture, missing postal rejection, incomplete-address request rejection, existing-address preservation, ownership/default/revision checks, default worker coordinates, worker listing and OTP/Busy regression coverage. Synthetic tenants are cleaned by the suites.
- Address/GPS/navigation tests: 20 passed, 0 failed.
- Frontend/backend type checks and targeted lint passed during implementation.
- Browser verification passed: first-visit high-accuracy acquisition, postal prompt, guest persistence across reload, login transfer, guest-draft removal, incomplete-field errors, OpenMaps confirmation, address-card refresh and shared worker coordinates. Widths 320, 390, 768 and 1440 pixels had no horizontal page overflow. The duplicate worker-location form is absent.
- Production frontend/backend build passed. A final frontend build covers the compatibility fallback for browsers without a geolocation permission-query API.
- External geocoding, tile imagery and Google iframe content are mocked in browser checks; local session and address APIs use isolated real records. Screenshots: [shared location addresses](screenshots/shared-location-addresses).
