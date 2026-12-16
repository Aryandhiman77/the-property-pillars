export const multiDealerFilters: readonly string[] = ["state", "city", "locality", "served", "specialization", "propertyType", "intent", "verification", "hasListings", "experience"];
export const dealerSearchKeys = ["state", "city", "locality", "served", "specialization", "propertyType", "intent", "verification", "featured", "rera", "hasListings", "experience"] as const;
export function readDealerSearch(query: Record<string, string | string[] | undefined>) {
  const result = new URLSearchParams();
  for (const field of dealerSearchKeys) {
    const value = query[field];
    for (const entry of (Array.isArray(value) ? value : value ? [value] : []).slice(0,100)) {
      if (entry.trim() && entry.length <= 160) {
        if (multiDealerFilters.includes(field)) result.append(field, entry.trim());
        else result.set(field, entry.trim());
      }
    }
  }
  for (const place of Array.isArray(query.place) ? query.place.slice(0, 8) : query.place ? [query.place] : []) {
    try {const p = JSON.parse(place); if (["state", "city", "locality"].includes(p.kind) && typeof p.value === "string" && p.value.length <= 160) result.append("place", place);} catch {}
  }
  return result.toString();
}
