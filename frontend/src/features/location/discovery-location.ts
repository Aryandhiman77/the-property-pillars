import {parseLocationSearch} from "@the-property-pillar/contracts";
/** One shared scope for homepage feeds, directory URLs and their View all links. */
export type DiscoveryLocation = {city?: string; county?: string; state?: string; countryCode?: string;cityId?:string;area?:string;places?:string[];locationMode?:"city"|"nearby"|"all"};
export const discoveryKeys=["nearCity","nearCounty","nearState","nearCountry","nearArea","nearCityId","locationMode"] as const;
/** Reset dependent geography, never price, property type or transaction purpose. */
export function changeDiscoveryLocation(current:URLSearchParams,place:DiscoveryLocation|null) {
  const next=new URLSearchParams(current);
  for(const key of [...discoveryKeys,"place","city","cityId","country","state","locality","location","locationKind","localityName","projectName","item","project","projectId","landmark","landmarkFrom","landmarkKind","latitude","longitude","radius","distance","mCity","mSupplier","page","cursor","q"])next.delete(key);
  for(const [key,value] of discoveryLocationParams(place))next.append(key,value);
  return next;
}
export function readSearchLocation(params:URLSearchParams):DiscoveryLocation|null{
  for(const raw of params.getAll("place"))try{
    const p=JSON.parse(raw);
    if(typeof p.value!=="string")continue;
    if(p.kind==="city")return {city:p.value,state:p.context,countryCode:p.country,cityId:p.cityId,places:params.getAll("place"),locationMode:"city"};
    if(p.kind==="locality")return {city:p.context,area:p.value,countryCode:p.country,cityId:p.cityId,places:params.getAll("place"),locationMode:"city"};
    if(p.kind==="state")return {state:p.value,countryCode:p.country,places:params.getAll("place"),locationMode:"city"};
  }catch{}
  const city=params.get("city")||params.get("location");
  if(city)return {city,countryCode:params.get("country")||undefined,state:params.get("state")||undefined,locationMode:"city"};
  const phrase=parseLocationSearch(params.get("q")||"");
  if(phrase)return {city:phrase.locations[0],countryCode:params.get("country")||undefined,locationMode:"city"};
  return readDiscoveryPreference(params);
}
export function searchLocationName(params:URLSearchParams,fallback?:DiscoveryLocation|null) {
  if(params.get("locationMode")==="all"&&!params.has("place")&&!params.has("city")&&!params.has("location"))return "";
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
  if(place?.locationMode==="all"){params.set("locationMode","all");return params;}
  if(place?.places?.length){for(const entry of place.places)params.append("place",entry);return params;}
  if(place?.locationMode)params.set("locationMode",place.locationMode);
  if(place?.cityId)params.set("nearCityId",place.cityId);
  for(const [key,value] of Object.entries({nearCity:place?.city,nearCounty:place?.county,nearState:place?.state,nearCountry:place?.countryCode}))if(value?.trim())params.set(key,value.trim());
  if(!place?.city&&!place?.county&&place?.state)params.append("place",JSON.stringify({kind:"state",value:place.state,country:place.countryCode}));
  if(!place?.city&&!place?.county&&!place?.state&&place?.countryCode)params.set("country",place.countryCode);
  return params;
}
/** Explicit city scope for counts; near* hints use the same default scope on the API. */
export function discoveryLocationScopeParams(place?: DiscoveryLocation | null) {
  if(place?.locationMode)return discoveryLocationParams(place);
  const params = new URLSearchParams();
  for (const value of [...new Set([place?.city, place?.county].map(s => s?.trim()).filter((s): s is string => Boolean(s)))]) {
    params.append("place", JSON.stringify({kind:"city", value, ...(place?.countryCode ? {country:place.countryCode}:{}), ...(place?.state ? {context:place.state}:{})}));
  }
  if (place?.countryCode) params.set("country", place.countryCode);
  return params;
}
export function readDiscoveryPreference(params:URLSearchParams):DiscoveryLocation|null {
  const city=params.get("nearCity")?.slice(0,120),county=params.get("nearCounty")?.slice(0,120),state=params.get("nearState")?.slice(0,120),countryCode=params.get("nearCountry")?.slice(0,2);
  const mode=params.get("locationMode"),locationMode=mode==="city"||mode==="nearby"||mode==="all"?mode:undefined;
  return city||county||locationMode?{city,county,state,countryCode,cityId:params.get("nearCityId")||undefined,locationMode}:null;
}
export function scopedLocationHref(path: string, place?: DiscoveryLocation | null, extra?: Record<string,string>) {
  const params = discoveryLocationParams(place);
  const [target,fragment]=path.split("#");
  const [pathname,query]=target.split("?");
  for (const [key,value] of new URLSearchParams(query)) params.append(key,value);
  for (const [key,value] of Object.entries(extra ?? {})) params.set(key,value);
  return pathname + (params.size ? "?" + params : "") + (fragment?"#"+fragment:"");
}
