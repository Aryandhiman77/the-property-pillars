import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import type {DeliveryCity} from "@the-property-pillar/contracts";

type CityRow = [id: string, name: string, countryCode: string, region: string, population: number, aliases: string[], latitude?: number, longitude?: number];
type IndexedCity = {city: DeliveryCity; nameKey: string; keys: string[]};

function placeKey(value: string) {
  return value.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

let index: ReturnType<typeof loadIndex> | undefined;

function loadIndex() {
  const source = new URL("../../data/delivery-cities.json.gz", import.meta.url);
  const rows = JSON.parse(gunzipSync(readFileSync(source)).toString("utf8")) as CityRow[];
  const byId = new Map<string, DeliveryCity>();
  const centres = new Map<string, {latitude: number; longitude: number}>();
  const byCountry = new Map<string, IndexedCity[]>();
  const byName = new Map<string, DeliveryCity[]>();
  for (const [id, name, countryCode, region, , aliases, latitude, longitude] of rows) {
    const city = {id, name, countryCode, region};
    const nameKey = placeKey(name);
    const keys = [...new Set([nameKey, ...aliases.map(placeKey)])].filter(Boolean);
    byId.set(id, city);
    if (typeof latitude === "number" && typeof longitude === "number") centres.set(id, {latitude, longitude});
    const countryCities = byCountry.get(countryCode) ?? [];
    countryCities.push({city, nameKey, keys});
    byCountry.set(countryCode, countryCities);
    for (const key of keys) {
      const matches = byName.get(key) ?? [];
      matches.push(city);
      byName.set(key, matches);
    }
  }
  return {byId, byCountry, byName, centres, nameKeys: [...byName.keys()].sort()};
}

export function allDeliveryCities() {
  return [...(index ??= loadIndex()).byId.values()];
}

export function getDeliveryCity(id: unknown) {
  return typeof id === "string" && /^\d{1,12}$/.test(id) ? (index ??= loadIndex()).byId.get(id) : undefined;
}

export function getDeliveryCityCentre(id: string) {
  return (index ??= loadIndex()).centres.get(id);
}
/** Explicit nearby discovery uses real catalogue centres, never a nationwide fallback. */
export function nearbyDeliveryCities(id:string,radiusKm=25) {
  const data=(index ??= loadIndex()),origin=data.centres.get(id),city=data.byId.get(id);
  if(!origin||!city)return [];
  const radians=(n:number)=>n*Math.PI/180;
  return [...data.centres].flatMap(([key,point])=>{
    const candidate=data.byId.get(key)!;
    if(candidate.countryCode!==city.countryCode||Math.abs(point.latitude-origin.latitude)>radiusKm/110)return [];
    const a=Math.sin(radians(point.latitude-origin.latitude)/2)**2+Math.cos(radians(origin.latitude))*Math.cos(radians(point.latitude))*Math.sin(radians(point.longitude-origin.longitude)/2)**2;
    const distance=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
    return distance<=radiusKm?[{city:candidate,distance}]:[];
  }).sort((a,b)=>a.distance-b.distance).slice(0,80).map(row=>row.city);
}
export function nearestDeliveryCity(latitude: number, longitude: number, maxKm = 35) {
  const data = (index ??= loadIndex());
  const radians = (value: number) => value * Math.PI / 180;
  let nearest: {city: DeliveryCity; distance: number} | undefined;
  for (const [id, centre] of data.centres) {
    if (Math.abs(centre.latitude - latitude) > maxKm / 110) continue;
    const a = Math.sin(radians(centre.latitude - latitude) / 2) ** 2 + Math.cos(radians(latitude)) * Math.cos(radians(centre.latitude)) * Math.sin(radians(centre.longitude - longitude) / 2) ** 2;
    const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    if (distance <= maxKm && (!nearest || distance < nearest.distance)) nearest = {city: data.byId.get(id)!, distance};
  }
  return nearest?.city;
}

export function catalogRegions(country: string) {
  return [...new Set(((index ??= loadIndex()).byCountry.get(country) ?? []).map(({city}) => city.region || city.name))]
    .sort((left, right) => left.localeCompare(right));
}

// Profile master pickers paginate independently of the short address suggestions.
export function catalogRegionCities(country: string, region: string) {
  return ((index ??= loadIndex()).byCountry.get(country) ?? [])
    .filter(({city}) => placeKey(city.region || city.name) === placeKey(region))
    .map(({city}) => city);
}

export function searchDeliveryCities(country: string, query: string, region?: string) {
  const key = placeKey(query);
  const source = (index ??= loadIndex()).byCountry.get(country) ?? [];
  const cities = region ? source.filter(({city}) => (city.region || city.name) === region) : source;
  if (!key) return cities.slice(0, 20).map(({city}) => city);
  const exact = [];
  const prefix = [];
  const aliases = [];
  for (const row of cities) {
    if (row.nameKey === key) exact.push(row.city);
    else if (row.nameKey.startsWith(key) && prefix.length < 20) prefix.push(row.city);
    else if (aliases.length < 20 && row.keys.some((name) => name.startsWith(key))) aliases.push(row.city);
    if (exact.length === 20) break;
  }
  return [...exact, ...prefix, ...aliases].slice(0, 20);
}

export function findDeliveryCities(query: unknown, country?: unknown, region?: unknown) {
  if (typeof query !== "string" || !query.trim()) return [];
  const key = placeKey(query);
  const matches = ((index ??= loadIndex()).byName.get(key) ?? [])
    .filter((city) => !country || city.countryCode === country);
  if (typeof region === "string" && region.trim()) {
    const regionMatches = matches.filter((city) => placeKey(city.region) === placeKey(region));
    if (regionMatches.length) return regionMatches;
  }
  const exact = matches.filter((city) => placeKey(city.name) === key);
  return exact.length ? exact : matches;
}

export function searchSuggestionCities(query: string, country?: string, preferred = "IN") {
  if (country) return searchDeliveryCities(country, query);
  const key = placeKey(query);
  if (!key) return [];
  const {byName, nameKeys} = index ??= loadIndex();
  const matches = new Map<string, DeliveryCity>();
  for (const city of [...findDeliveryCities(query), ...searchDeliveryCities(preferred, query).slice(0, 7)]) {
    matches.set(city.id, city);
  }
  let low = 0;
  let high = nameKeys.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (nameKeys[middle]! < key) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < nameKeys.length && nameKeys[index]!.startsWith(key) && matches.size < 20; index++) {
    for (const city of byName.get(nameKeys[index]!) ?? []) {
      matches.set(city.id, city);
      if (matches.size >= 20) break;
    }
  }
  return [...matches.values()].slice(0, 20);
}
