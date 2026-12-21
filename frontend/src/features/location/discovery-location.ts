import {parseLocationSearch} from "@the-property-pillar/contracts";
/** One shared scope for homepage feeds, directory URLs and their View all links. */
export type DiscoveryLocation = {city?: string; county?: string; state?: string; countryCode?: string};
export function searchLocationName(params:URLSearchParams,fallback?:DiscoveryLocation|null) {
  const names=params.getAll("place").flatMap(value=>{try{const place=JSON.parse(value);return ["city","state","locality"].includes(place.kind)&&typeof place.value==="string"?[place.value]:[];}catch{return [];}});
  if(names.length)return [...new Set(names)].join(", ");
  for(const key of ["city","location","locality","state"])if(params.get(key)?.trim())return params.get(key)!.trim();
  const phrase=parseLocationSearch(params.get("q")||"");
  if(phrase)return phrase.locations.join(", ");
  if(params.get("q")||params.get("country"))return "";
  return params.get("nearCity")||params.get("nearCounty")||fallback?.city||fallback?.county||"";
}
export function discoveryLocationParams(place?: DiscoveryLocation | null) {
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries({nearCity:place?.city,nearCounty:place?.county,nearState:place?.state,nearCountry:place?.countryCode}))if(value?.trim())params.set(key,value.trim());
  return params;
}
/** Explicit city scope for counts; near* hints use the same default scope on the API. */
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
