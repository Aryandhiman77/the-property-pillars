# Missing listings after location filtering

See [Address defaults and discovery order](ADDRESS_DEFAULTS_AND_DISCOVERY_ORDER.md) for the latest change: default local-first sorting retains all locations, and user search/filters suppress header preferences. Compatibility rules below still apply to explicitly selected city/state scopes.

15 December 2026.

The regression came from requiring an exact state match in city filters. The existing Ambala dataset has 21 published properties with a valid city/country and no state. Exact state filtering excluded all 21. Dealer and builder discovery had the same missing-state issue. Materials also used canonical catalogue city names, including `Ambāla` and `Ambala Sadar`, while postal lookup supplied `Ambala` and the county supplied `Ambala Cantt`.

City discovery now accepts a matching city/country when the legacy state is missing or blank. A known, different state remains excluded. Shared catalogue-aware city variants support diacritics and local administrative suffixes, while rejecting unrelated alias towns and different countries. The same rules apply to recommendations, category counts, dealers, builders, professionals and workers. Explicit state filters continue to require the selected state.

Verification uses both isolated fixtures (missing state, known wrong state, foreign same-name city, city variants) and actual public listing data. The restored Ambala scope returns 21 properties, 27 materials and two builders. Browser verification uses real listing API responses: six homepage property cards, four local material categories and the scoped View all directory. No production records were rewritten.
