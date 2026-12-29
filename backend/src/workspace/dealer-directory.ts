import {z} from "zod";
import {propertyTypeKey,normalizeLocationSearchInput,businessSpecialisationLabels,businessSpecialisationLabel} from "@the-property-pillar/contracts";
import {workspacePrisma as db} from "./db.js";
import {publicDealerCardDetails} from "../profiles/dealer-cards.js";
import {placeQuery} from "./search-filters.js";
import {publicDealerWhere} from "./dealer-visibility.js";
import {discoveryCityNames,discoveryPlaceNames} from "../locations/discovery-names.js";
import {hasDiscoverySearch,defaultDiscoveryPlaces,discoveryPreferenceShape} from "./discovery-order.js";

const text = z.string().trim().max(160).optional();
const multiple = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(value => value === undefined ? [] : Array.isArray(value) ? value : [value], z.array(schema).max(100));
export const dealerQuery = z.preprocess(input=>normalizeLocationSearchInput(input,"dealers"),z.object({
  ...discoveryPreferenceShape,
  q: text, country: text, state: multiple(z.string().trim().min(1).max(160)), city: multiple(z.string().trim().min(1).max(160)),
  locality: multiple(z.string().trim().min(1).max(160)), served: multiple(z.string().trim().min(1).max(160)),
  specialization: multiple(z.string().trim().min(1).max(160)), propertyType: multiple(z.string().trim().min(1).max(160)), intent: multiple(z.enum(["SALE", "RENT", "LEASE"])),
  verification: multiple(z.enum(["VERIFIED", "UNVERIFIED"])),
  featured: z.literal("1").optional(), rera: z.literal("1").optional(),
  hasListings: multiple(z.enum(["1", "0"])), experience: multiple(z.coerce.number().int().min(0).max(300)),
  item: text, page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["match", "newest", "name", "listings", "experience"]).default("match"),
  nearCity: text, nearCounty:text, nearArea: text, nearState: text, nearCountry: text, place: placeQuery,
}));
type Query = z.infer<typeof dealerQuery>;

type PublishedLocations = {ownerId: string; countries: string[]; states: string[]; cities: string[]; localities: string[]; propertyTypes: string[]; intents: string[]; propertyCount: number};
const clean = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const unique = (values: unknown[]): string[] => [...new Set(values.map(clean).filter(Boolean))];
const strings = (value: unknown): string[] => Array.isArray(value) ? unique(value) : [];
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const key = (value: string) => value.trim().toLocaleLowerCase();

export async function loadDealerDirectory(tenantId: string) {
  const [users, locations] = await Promise.all([
    db.user.findMany({where: publicDealerWhere(tenantId), orderBy: [{createdAt: "desc"}, {id: "desc"}], select: {
      id: true, fullName: true, profileLogoUrl: true, profileLocation: true, aboutMe: true,
      featuredAt: true, createdAt: true, updatedAt: true,
      domainProfiles: {where: {role: "DEALER"}, select: {id: true, verification: true,
        choices: {select: {field: true, master: {select: {name: true, code: true}}}},
        dealerProfile: {select: {agencyName: true, about: true, specializations: true, locationsServed: true,
          localityText: true, yearsExperience: true, establishedYear: true, reraRegistered: true, reraNumber: true}},
      }},
      ownedItems: {where: {tenantId, collection: "DEALER_PROFILES", status: {notIn: ["REJECTED", "SUSPENDED", "ARCHIVED"]}},
        orderBy: [{updatedAt: "desc"}, {id: "desc"}], take: 1, select: {id: true, title: true, status: true, publicAt: true, data: true}},
    }}),
    db.$queryRaw<PublishedLocations[]>`
      SELECT w."ownerId", COUNT(*)::int AS "propertyCount",
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'countryCode'),'')),NULL) AS countries,
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'state'),'')),NULL) AS states,
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'city'),'')),NULL) AS cities,
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'locality'),'')),NULL) AS localities,
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'propertyType'),'')),NULL) AS "propertyTypes",
        array_remove(array_agg(DISTINCT NULLIF(trim(w.data->>'listingIntent'),'')),NULL) AS intents
      FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" AND u."tenantId"=w."tenantId"
      WHERE w."tenantId"=${tenantId} AND u.role='DEALER' AND u.status='ACTIVE'
        AND w.collection='PROPERTIES' AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL
      GROUP BY w."ownerId"`,
  ]);
  const byOwner = new Map(locations.map(row => [row.ownerId, row]));
  return users.map(user => {
    const profile = user.domainProfiles[0], details = profile?.dealerProfile, legacy = user.ownedItems[0];
    const saved = object(legacy?.data), listing = byOwner.get(user.id);
    const choices = (names: string[]) => profile?.choices.filter(c => names.includes(c.field)) ?? [];
    const served = Array.isArray(details?.locationsServed) ? details.locationsServed.map(object) : [];
    const countries = unique([...(listing?.countries ?? []), saved.countryCode,
      ...choices(["country", "countries"]).map(c => c.master.code).filter(code => code && /^[A-Z]{2}$/.test(code))]);
    const states = unique([...(listing?.states ?? []), saved.state, ...choices(["state", "states"]).map(c => c.master.name)]);
    const cities = unique([...(listing?.cities ?? []), ...(listing?.cities.length ? [] : [saved.city]), ...strings(saved.citiesServed),
      ...choices(["city", "cities", "citiesServed"]).map(c => c.master.name), ...served.filter(s => s.kind === "city").map(s => s.value)]);
    const localities = unique([...(listing?.localities ?? []), saved.locality, details?.localityText, ...served.filter(s => s.kind === "locality").map(s => s.value)]);
    const specializations = businessSpecialisationLabels("DEALER", unique([...(details?.specializations ?? []), ...strings(saved.specializations), ...choices(["specializations"]).map(c => c.master.name)]));
    const years = details?.yearsExperience ?? (details?.establishedYear && details.establishedYear <= new Date().getUTCFullYear()
      ? new Date().getUTCFullYear() - details.establishedYear : typeof saved.yearsExperience === "number" ? saved.yearsExperience : undefined);
    return {id: user.id, name: clean(details?.agencyName) || clean(saved.agencyName) || user.fullName,
      representative: user.fullName, about: clean(details?.about) || clean(user.aboutMe), logo: user.profileLogoUrl,
      featured: Boolean(user.featuredAt), verified: profile?.verification === "VERIFIED" || (!profile && legacy?.status === "VERIFIED" && Boolean(legacy.publicAt)),
      aliases: unique([user.id, profile?.id, legacy?.id, saved.slug]),
      countries, states, cities, localities, specializations,
      propertyTypes: unique((listing?.propertyTypes ?? []).map(propertyTypeKey)), intents: listing?.intents ?? [],
      propertyCount: listing?.propertyCount ?? 0, yearsExperience: years,
      rera: Boolean(details?.reraRegistered && clean(details.reraNumber) || clean(saved.reraNumber)),
      createdAt: user.createdAt.toISOString(), updatedAt: user.updatedAt.toISOString(),
    };
  });
}
export type DealerRow = Awaited<ReturnType<typeof loadDealerDirectory>>[number];
const equal = (items: string[], value: string | undefined) => !value || items.some(item => key(item) === key(value));
export function matchesDealer(row: DealerRow, query: Query, omit = "") {
  const places=query.place.length?query.place:defaultDiscoveryPlaces(query);
  if (query.item && !row.aliases.includes(query.item)) return false;
  if (omit !== "q" && query.q && ![row.name, row.representative, row.about, ...row.cities, ...row.states, ...row.localities, ...row.specializations].some(value => key(value).includes(key(query.q!)))) return false;
  if (omit !== "country" && !equal(row.countries, query.country)) return false;
  for (const [field, entries] of [["state", row.states], ["city", row.cities], ["locality", row.localities],
    ["served", [...row.cities, ...row.localities]], ["specialization", row.specializations], ["intent", row.intents]] as const) {
    if (omit !== field && query[field].length && !query[field].some(value => equal([...entries], field === "specialization" ? businessSpecialisationLabel("DEALER", value) : value))) return false;
  }
  if (omit !== "propertyType" && query.propertyType.length && !query.propertyType.some(value => equal(row.propertyTypes, propertyTypeKey(value)))) return false;
  if (omit !== "verification" && query.verification.length && !query.verification.includes(row.verified ? "VERIFIED" : "UNVERIFIED")) return false;
  if (omit !== "featured" && query.featured && !row.featured) return false;
  if (omit !== "rera" && query.rera && !row.rera) return false;
  if (omit !== "hasListings" && query.hasListings.length && !query.hasListings.includes(row.propertyCount > 0 ? "1" : "0")) return false;
  if (omit !== "experience" && query.experience.length && (row.yearsExperience === undefined || row.yearsExperience < Math.min(...query.experience))) return false;
  if (places.length && !places.some(p => equal(row.countries, p.country) &&
    (p.kind === "state" ? equal(row.states, p.value) : p.kind === "city" ? discoveryPlaceNames(p).some(name=>equal(row.cities,name)) && (!row.states.length||equal(row.states,p.context)) : equal(row.localities, p.value)))) return false;
  return true;
}
export function dealerFacets(rows: DealerRow[], query: Query): Partial<Record<"country" | "state" | "city" | "locality" | "specialization" | "propertyType" | "intent" | "verification" | "featured" | "rera" | "hasListings" | "experience", string[]>> & {_counts: Record<string, Record<string, number>>} {
  const fields = {country: "countries", state: "states", city: "cities", locality: "localities", specialization: "specializations", propertyType: "propertyTypes", intent: "intents"} as const;
  const values: Record<string, string[]> = {}, counts: Record<string, Record<string, number>> = {};
  const add = (field: string, value: string) => {if (value) (counts[field] ??= {})[value] = ((counts[field] ??= {})[value] ?? 0) + 1;};
  for (const field of [...Object.keys(fields), "verification", "featured", "rera", "hasListings", "experience"]) {
    for (const row of rows.filter(row => matchesDealer(row, query, field))) {
      if (field in fields) for (const value of row[fields[field as keyof typeof fields]]) add(field, value);
      else if (field === "verification") add(field, row.verified ? "VERIFIED" : "UNVERIFIED");
      else if (field === "featured" && row.featured) add(field, "1");
      else if (field === "rera" && row.rera) add(field, "1");
      else if (field === "hasListings") add(field, row.propertyCount > 0 ? "1" : "0");
      else if (field === "experience" && row.yearsExperience !== undefined) add(field, String(row.yearsExperience));
    }
    if (counts[field]) values[field] = Object.keys(counts[field]!).sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
  }
  const experienced = rows.filter(row => matchesDealer(row, query, "experience") && row.yearsExperience !== undefined);
  const years = unique(experienced.map(row => String(row.yearsExperience))).sort((a, b) => Number(a) - Number(b));
  if (years.length) {
    values.experience = years;
    counts.experience = Object.fromEntries(years.map(year => [year, experienced.filter(row => row.yearsExperience! >= Number(year)).length]));
  }
  return {...values, _counts: counts};
}
export async function searchDealers(tenantId: string, query: Query, paged: boolean) {
  const all = await loadDealerDirectory(tenantId);
  const rows = all.filter(row => matchesDealer(row, query));
  const names=!hasDiscoverySearch(query)?[...new Set([query.nearCity,query.nearCounty].filter((name):name is string=>Boolean(name)).flatMap(name=>discoveryCityNames(name,query.nearCountry,query.nearState)))]:[];
  const nearby = (row: DealerRow) => names.length&&(!query.nearCountry||equal(row.countries,query.nearCountry))&&(!row.states.length||equal(row.states,query.nearState)) ? Number(names.some(name=>equal(row.cities,name)))*4 +
    Number(Boolean(query.nearArea && equal(row.localities, query.nearArea))) * 2 + Number(Boolean(query.nearState && equal(row.states, query.nearState)))
    : 0;
  rows.sort((a, b) => (query.sort === "name" ? a.name.localeCompare(b.name) : query.sort === "listings" ? b.propertyCount - a.propertyCount
    : query.sort === "experience" ? (b.yearsExperience ?? -1) - (a.yearsExperience ?? -1)
      : query.sort === "newest" ? b.createdAt.localeCompare(a.createdAt) : nearby(b) - nearby(a) || Number(b.featured) - Number(a.featured)) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  const pageSize = Math.min(query.limit, 20), skip = paged ? (query.page - 1) * pageSize : 0;
  const selected = rows.slice(skip, skip + (paged ? pageSize : query.limit));
  const cards = await publicDealerCardDetails(tenantId, selected.map(row => row.id));
  const items = selected.map(row => {
    const card = cards.get(row.id);
    return {id: row.id, collection: "DEALER_PROFILES", title: row.name, description: row.about,
      status: row.verified ? "VERIFIED" : "UNVERIFIED", createdAt: row.createdAt, updatedAt: row.updatedAt,
      data: {slug: query.item || row.id, profileId: row.id, dealerName: row.representative, agencyName: row.name,
        verified: row.verified, featured: row.featured, logoUrl: row.logo, countryCode: row.countries[0], state: row.states[0],
        city: row.cities[0], locality: row.localities[0], citiesServed: row.cities, specializations: row.specializations,
        propertyCount: row.propertyCount, saleCount: card?.saleCount ?? 0, rentCount: card?.rentCount ?? 0,
        yearsExperience: row.yearsExperience, locations: card?.locations.length ? card.locations : [...row.localities, ...row.cities].slice(0, 3),
        coverUrl: card?.coverUrl, coverSource: card?.coverSource, coverFallbackUrl: card?.coverFallbackUrl,
        contact: card?.contact, rating: card?.rating, reviewCount: card?.reviewCount, memberSince: row.createdAt,
      }};
  });
  return paged ? {items, related: [], total: rows.length, page: query.page, pageSize} : items;
}
