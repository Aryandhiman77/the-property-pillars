# Address entry, postal lookup and map confirmation

Implemented 14 December 2026 in the shared address editor used by all account profiles and worker hiring.

- Details are followed by a separate map screen. Indian six-digit PIN codes fill city, state and country through the existing postal lookup. Editable values and in-flight request guards prevent late suggestions from overwriting a manually entered street.
- Granted browser location permission automatically supplies an initial pin and Maps link. The user explicitly approved sharing coordinates with Photon for street/address suggestions. Names, phone numbers and entered address text are not sent. The street remains editable, and unavailable lookup data falls back to the local city catalogue and manual entry.
- The map screen includes the Maps-link field, Apply link, pin editor, location confirmation and preview. Short Google share links use the existing guarded server resolver. Reverse lookup updates labels only; it never replaces the selected coordinates.
- Map panning changes the camera, not the selected coordinates. Only a click or marker drag selects a new point. The editor now shows OpenMaps alone; Use this location replaces it with a Google preview. Edit location restores the picker. See the current [shared confirmation flow](OPENMAPS_CONFIRMATION_FLOW.md); earlier viewport-overlay checks below describe the previous implementation.
- A coarse GPS candidate can seed address confirmation without the service-GPS error. Explicit instant-service requests retain their accuracy and freshness checks; a coarse address fix does not automatically choose instant mode.
- The first address becomes default on the server. Later addresses expose a compact Set as default button in the editor and a three-dot menu on their saved cards. The default endpoint checks ownership and revision, locks the account and preserves exactly one default.

## Lookup provider

The default reverse endpoint is Photon, with a timeout, short request throttle, deduplication and bounded in-memory caching. `ADDRESS_REVERSE_URL` can select another controlled Photon deployment. This lookup runs on initial address acquisition or explicit pin confirmation, never on map pans or tracking updates. Its public server is intended for occasional requests and has no availability guarantee; larger deployments should configure their own instance. See [Photon's demo-server guidance](https://github.com/komoot/photon#demo-server) and [API documentation](https://github.com/komoot/photon/blob/master/docs/api-v1.md). OpenStreetMap attribution appears in the editor.

## Verification

- Production build passed.
- Workspace tests: 99 passed, 0 failed, 29 optional cases skipped.
- Dedicated address/worker API suite: 5 passed, including first-default, default switching, foreign-account denial and stale revisions.
- Postal and reverse lookup tests: 10 passed. GPS/navigation regressions: 8 passed.
- Browser checks: automatic granted GPS at 122 m accuracy, editable street preservation, postal autofill, two map stages, pan without pin movement, matching viewport heights, default menu, light/dark themes and 320–1440 px widths.
- Live reverse-address endpoint returned 200 with street/city/country suggestions for a controlled test coordinate. Browser map-camera checks isolate external iframe/tile content; they verify local selection and sizing rather than Google-rendered landmarks.
- Isolated browser fixtures were removed after verification. No real user records were changed.

Screenshots: [address flow](screenshots/address-postal-map).
