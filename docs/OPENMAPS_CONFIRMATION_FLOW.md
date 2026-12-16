# Profile location selection

Updated 14 December 2026 (Asia/Kolkata).

All shared profile map fields and saved-address forms now use this sequence:

1. GPS pickup, a changed Maps pin link, or Edit location opens the pinnable OpenFreeMap editor.
2. Panning moves the camera without changing the selected coordinates. Clicking the map or dragging the marker selects a point.
3. Use this location explicitly confirms the point, closes OpenMaps and renders a separate Google Maps preview using the same coordinates.
4. Edit location removes the preview and returns to OpenMaps. Cancelling an address edit restores its last confirmed point, when available.

The previous Google-over-OpenMaps overlay and transparent free-map canvas are removed. Google is not loaded while selecting a new point. Previously saved, confirmed profile locations can show their preview when reloaded. Unconfirmed profile map changes cannot be saved; the address confirmation checkbox alone cannot bypass Use this location. Short share links resolve into the OpenMaps editor before confirmation; changing the link cancels an outstanding resolution request.

This uses OpenFreeMap/MapLibre for editing and the existing Google iframe for confirmed previews. No paid Google Maps JavaScript SDK was enabled. Existing geolocation, address lookup and instant-service accuracy rules remain in place.

## Verification

- Buyer, owner, dealer, builder, material vendor, professional and skilled-worker browser checks passed: OpenMaps first, stable pin while panning, click selection, explicit confirmation, matching preview coordinates and Edit returning to OpenMaps.
- No Google iframe/request before confirmation and no paid Google SDK request were observed in these checks.
- Responsive checks passed at 320, 390, 768 and 1440 pixels, without horizontal page overflow.
- GPS, coordinate and profile-navigation tests: 19 passed, 0 failed.
- Production build and targeted lint passed before final documentation cleanup.

Browser checks use isolated synthetic accounts and mocked external tile/iframe responses. They verify the local interaction, request timing and coordinates, rather than external Google landmark imagery. Fixtures are removed after verification.

Screenshots: [editor and confirmed preview](screenshots/openmaps-confirmation).
