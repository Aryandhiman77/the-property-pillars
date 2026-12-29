import type {PincodeLocation} from "../address/use-pincode-lookup";

export type PlaceOption = {id: string; name: string; region?: string};

export function placeNameKey(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Never pick a prefix match or silently choose between namesake cities. */
export function exactPlaceCity(options: PlaceOption[], name: string) {
  const matches = options.filter(option => placeNameKey(option.name) === placeNameKey(name));
  return matches.length === 1 ? matches[0] : undefined;
}

export function localityChoices(options: PlaceOption[], postal: PincodeLocation | null, country: string, city: string, region: string, query: string) {
  const matchesPostal = country === "IN" && postal && placeNameKey(postal.city) === placeNameKey(city)
    && Boolean(region) && placeNameKey(postal.state) === placeNameKey(region);
  const items = [...options, ...(matchesPostal ? [...postal.areas, postal.area].filter((name): name is string => Boolean(name?.trim())).map(name => ({id: name, name})) : [])];
  const seen = new Set<string>(), term = placeNameKey(query);
  return items.filter(option => {
    const key = placeNameKey(option.name);
    if (!key || seen.has(key) || !key.includes(term)) return false;
    seen.add(key);
    return true;
  });
}
