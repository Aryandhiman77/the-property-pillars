/** One shared scope for homepage feeds, directory URLs and their View all links. */
export type DiscoveryLocation = {city?: string; county?: string; state?: string; countryCode?: string};
export function discoveryLocationParams(place?: DiscoveryLocation | null) {
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries({nearCity:place?.city,nearCounty:place?.county,nearState:place?.state,nearCountry:place?.countryCode}))if(value?.trim())params.set(key,value.trim());
  return params;
}
/** Explicit local counts, separate from the default (non-restricting) order. */
export function discoveryLocationScopeParams(place?: DiscoveryLocation | null) {
  const params = new URLSearchParams();
  for (const value of [...new Set([place?.city, place?.county].map(s => s?.trim()).filter((s): s is string => Boolean(s)))]) {
    params.append("place", JSON.stringify({kind:"city", value, ...(place?.countryCode ? {country:place.countryCode}:{}), ...(place?.state ? {context:place.state}:{})}));
  }
  if (place?.countryCode) params.set("country", place.countryCode);
  return params;
}
export function readDiscoveryPreference(params:URLSearchParams):DiscoveryLocation|null {
  const city=params.get("nearCity")?.slice(0,120),county=params.get("nearCounty")?.slice(0,120),state=params.get("nearState")?.slice(0,120),countryCode=params.get("nearCountry")?.slice(0,2);
  return city||county?{city,county,state,countryCode}:null;
}
export function scopedLocationHref(path: string, place?: DiscoveryLocation | null, extra?: Record<string,string>) {
  const params = discoveryLocationParams(place);
  const [target,fragment]=path.split("#");
  const [pathname,query]=target.split("?");
  for (const [key,value] of new URLSearchParams(query)) params.append(key,value);
  for (const [key,value] of Object.entries(extra ?? {})) params.set(key,value);
  return pathname + (params.size ? "?" + params : "") + (fragment?"#"+fragment:"");
}
