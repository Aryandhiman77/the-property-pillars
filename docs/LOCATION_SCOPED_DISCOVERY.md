# Location pickup, saved addresses and local discovery

Latest behavior: [Address defaults and discovery order](ADDRESS_DEFAULTS_AND_DISCOVERY_ORDER.md). Header location now supplies default ordering hints, not automatic hard filters; explicit searches override it. The header shows city/country and address capture also uses API name/street/village and a default landmark.

Current behavior (15 December 2026):

- Each website open requests fresh browser geolocation with `enableHighAccuracy: true` and `maximumAge: 0`. Native browser denial is respected; granting permission starts pickup without a reload.
- The backend reverse-geocodes coordinates through Photon. Country name, uppercase ISO country code, county, street, locality and postal code come from that response. Indian six-digit PIN codes resolve city/state/state code through the existing postal service first. Missing or failed postal lookup falls back to Photon, without moving the GPS pin or inventing a neighbouring locality. Other countries retain Photon address components.
- County and postal city are separate. The header displays county and country; if county is missing, city/state is the fallback. Approximate GPS remains marked as approximate.
- Every successful header pickup with country/postal code is reconciled into the signed-in user's private address book. Guests retain their draft in local storage for registration/sign-in. Missing postal code opens postal setup. Repeated pickups within 100 metres and the same country/PIN reuse the address; they never overwrite completed user-entered details or an existing default. A distinct location creates another non-default address. The first address is default. The existing 20-address limit applies.
- Discovery accepts device readings up to 1 km with their real accuracy. Automatically captured addresses over 50 m are partial, unconfirmed map pins. Service requests require map confirmation plus complete contact/street/landmark/postal details. Unconfirmed addresses do not change a worker's work location.
- Shared `place` filters include the postal city and county as alternatives, with country and state context. Homepage properties (including recommendations/featured), featured accounts/dealers/builders, professionals, workers, materials and jobs use this scope. View all links retain the same filters, and directories accept them without replacing an explicit URL city/page during startup GPS.
- Homepage discovery feeds wait for the initial location result, preventing an initial flash/request of unfiltered global results. Permission denial or unavailable location still permits general browsing. Identical address saves retain the existing list state.
- Published worker listings use their default saved address's postal city/county instead of choosing a neighbouring settlement's centroid as the city name. Public coordinates remain approximate.
- County metadata enrichment preserves the worker's approved free-text address and profile revision, while refreshing its discovery location.
- Homepage material categories use the same listing filters/counts as material search, exclude empty categories in the selected location, and show at most 20. Category links and the top-right View all link retain location filters.

No Google Maps paid SDK or geocoding API was enabled.

Validation:

- 19 focused unit checks: postal fallback, county/country separation, filter URL restoration, fresh high-accuracy GPS, partial-address and pin-confirmation rules.
- Isolated API discovery check: all six directories, featured accounts/builders, category counts, recommendations, empty location, and same-name city in another country.
- Six isolated address/service checks, including GPS jitter dedupe, distinct non-default address, partial map confirmation, ownership and service-request validation.
- Isolated Playwright browser: startup pickup, county/country label, country/PIN/city persistence, repeat visit without duplicates, distinct location save, scoped feeds/View all links, maximum 20 categories and 390 px mobile overflow check.

Test tenants are synthetic and removed after verification. Physical GPS accuracy still depends on the user's browser/device.
