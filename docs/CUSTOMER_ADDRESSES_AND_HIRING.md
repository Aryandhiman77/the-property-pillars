# Customer addresses and worker hiring

Implemented 14 December 2026.

## Profile and address book

Buyer profiles no longer expose budget, preferred locations, alerts or property preferences. Every role's account step ends with **My addresses**. Customers can add, view, edit and select a default address without changing their public business or work location.

An address contains contact name, mobile number, address lines, landmark, city, state, country, postal code and a confirmed map pin. Name, mobile, first address line, city, country and confirmed coordinates are required. GPS uses the existing high-accuracy browser flow; users can correct the pin with the free map editor. The confirmed position appears in the Google Maps preview. No paid Google Maps SDK was enabled.

`/api/v1/account/addresses` provides private, authenticated CRUD. Addresses are scoped to the current tenant and user; edits use `updatedAt` to reject stale changes. The additive migration is `20261212120000_customer_address_book`.

## Hire and call

Hire first opens saved-address selection. Add and edit work inside that popup. After choosing an address, the customer describes the work and confirms sharing before an enquiry is sent. Location permission is attempted on Hire; denying GPS still allows a manually confirmed address and a normal request. Instant requests retain the fresh-location requirements.

The server resolves the selected address itself and checks its revision, so a stale or tampered client snapshot cannot silently change the destination. Saving an address, cancelling a popup or logging in does not automatically hire a worker.

Call and Show open an authorized contact-number popup with similar workers. They record one contact-only enquiry, which cannot be accepted until the customer supplies the work and address. Subsequent Hire upgrades that same enquiry instead of creating a duplicate.

Worker cards and recommendations use the selected location for kilometres. Before acceptance these are approximate distances to the public service area, preserving the worker's private pin. Existing authorized live-tracking and road-distance behavior remains in place after acceptance. An active accepted request still prevents a second acceptance until completion.

## Validation

- Root production build passed; the final location-priority adjustment also received a frontend production build.
- Address/API integration: 5 tests passed; discovery/contact regression: 8 passed.
- Real Redis, Socket.IO and OSRM service lifecycle: 30 passed.
- Workspace `npm test`: passed, with no failures (optional integration cases are run separately above).
- GPS and profile-navigation tests: 8 passed. Targeted lint passed.
- Browser checks covered address add/edit, denied GPS, explicit hiring, phone enquiries, same-record upgrade, dark mode and widths from 320 to 1440 px. Isolated test accounts and records were removed afterward.

Screenshots are in [screenshots/customer-addresses](screenshots/customer-addresses).
