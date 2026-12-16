# Address defaults and location ordering

Updated 15 December 2026.

Photon name, house/street and village (when returned) compose the editable address line 1. The returned name is also the default landmark. City/state continue to resolve from the Indian PIN first, falling back to Photon on lookup failure. These mapped values are saved into My addresses, including guest drafts imported after sign-in. Existing user-edited address details are preserved.

The header shows city and country, using a smaller 400-weight label on desktop and mobile. County remains separate location metadata.

Header location is now a default ordering preference (`nearCity`, `nearCounty`, `nearState`, `nearCountry`), rather than an implicit `place`/country constraint. Matching local listings come first; other locations remain available and included in pagination totals. Homepage feeds and default View all links carry ordering hints. Category counts remain explicitly local, but selecting a category is an independent user filter.

Keyword, city/state/place, category, type, budget and other user filters suppress header preferences. Search suggestions also do not inject the header location. Choosing another city/state in search therefore queries that location, while the header can remain in the current city. Updating the header while a search is active preserves that search. A manual header selection from the homepage opens default listings with ordering hints only.

Validation covers all six listing APIs, recommendations, builders, missing-state records, city aliases, same-name foreign cities, default global totals, local-first ordering and explicit search/place overrides. Browser checks use real listing responses: 210 default properties retained, Ambala first, independent Patna search returning 20 results, saved address/landmark defaults, normal-weight city/country label, and responsive 320/390 px layouts.

This replaces the earlier hard-scoping behavior described in LOCATION_SCOPED_DISCOVERY.md and LISTING_LOCATION_COMPATIBILITY.md. No paid map SDK was introduced.

Verification notes: backend production compilation, focused unit/API checks, lint and real-browser checks passed. The frontend production build was stopped after more than eight minutes in optimized compilation; a completed production build is not claimed. The development website and API are checked separately.
