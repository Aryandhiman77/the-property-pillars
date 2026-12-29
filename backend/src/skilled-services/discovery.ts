import {catalogueRows,catalogueSearchValues} from "../profiles/catalogue.js";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {normalizeLocationSearchInput,workerTradeGroups,workerTradeGroup,workerRateBases,workerRates} from "@the-property-pillar/contracts";
import {ApiError} from "../utils/api-error.js";
import { prisma as db } from "../database/prisma.js";
import {
  findDeliveryCities,
  getDeliveryCityCentre,
} from "../locations/delivery-cities.js";
import { publicBusinessProfiles } from "../profiles/public.js";
import {placeQuery} from "../workspace/search-filters.js";
import {discoveryCityNames,discoveryPlaceNames} from "../locations/discovery-names.js";
import {hasDiscoverySearch,defaultDiscoveryPlaces,discoveryPreferenceShape} from "../workspace/discovery-order.js";

export function publicWorkerArea(
  city: unknown,
  country: unknown,
  state?: unknown,
) {
  if (typeof city !== "string" || !city.trim()) return undefined;
  const match = findDeliveryCities(
    city,
    typeof country === "string" ? country : undefined,
    typeof state === "string" ? state : undefined,
  ).find((item) => item.name.toLowerCase() === city.trim().toLowerCase());
  return match ? getDeliveryCityCentre(match.id) : undefined;
}
export const workerDiscoveryQuery = z.preprocess(input=>normalizeLocationSearchInput(input,"workers"),z.object({
  ...discoveryPreferenceShape,
  place: placeQuery,
  q: z.string().trim().max(160).default(""),
  trade: z.preprocess(value=>(value===undefined?[]:Array.isArray(value)?value:[value]).filter(entry=>entry!==""),z.array(z.string().trim().min(1).max(150)).max(60)),
  tradeGroup:z.enum(workerTradeGroups.map(group=>group.code) as [string,...string[]]).optional(),
  rateBasis:z.enum(workerRateBases).optional(),
  city: z.string().trim().max(120).optional(),
  location: z.string().trim().max(120).optional(),
  nearCity: z.string().trim().max(120).optional(),
  nearCounty:z.string().trim().max(120).optional(),
  nearState: z.string().max(120).optional(),
  country: z.string().max(2).optional(),
  nearCountry: z.string().max(2).optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  radius: z.coerce.number().positive().max(10000).optional(),
  travel: z.enum(["1", "0"]).optional(),
  availability: z.enum(["AVAILABLE", "BUSY"]).optional(),
  experience: z.coerce.number().min(0).max(100).optional(),
  rating: z.coerce.number().min(0).max(5).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  currency: z.string().max(3).optional(),
  sort: z
    .enum([
      "match",
      "relevance",
      "newest",
      "price-asc",
      "price-desc",
      "price-low",
      "price-high",
      "distance",
      "rating",
    ])
    .default("relevance"),
  item: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(40).default(20),
  exclude: z.string().max(12000).optional(),
}));
export async function discoverWorkers(
  tenantId: string,
  q: z.infer<typeof workerDiscoveryQuery>,
  transaction?:Prisma.TransactionClient,
) {
  const database=transaction??db;
  const compare=q.rateBasis||q.minPrice!=null||q.maxPrice!=null||q.sort.startsWith("price-");
  if(compare&&(!q.currency||!q.rateBasis))throw new ApiError(422,"WORKER_RATE_BASIS_REQUIRED","Choose a currency and rate basis before comparing service rates.",{rateBasis:["Select Hourly, Daily, Weekly, Per Job, Contract or Service."]});
  if(q.minPrice!=null&&q.maxPrice!=null&&q.minPrice>q.maxPrice)throw new ApiError(422,"INVALID_WORKER_RATE","Maximum service rate must be at least the minimum.");
  if(!q.place.length)q={...q,place:defaultDiscoveryPlaces(q)};
  const explicitCity=q.location||q.city;
  const usePreference=!hasDiscoverySearch(q);
  const city = explicitCity || q.place.find(place=>place.kind==="city")?.value || (usePreference?q.nearCity:undefined),
    country = q.country || q.place[0]?.country || (usePreference?q.nearCountry:undefined);
  const origin =
    q.latitude != null && q.longitude != null
      ? { latitude: q.latitude, longitude: q.longitude }
      : publicWorkerArea(city, country, q.nearState);
  const distance = origin
    ? Prisma.sql`CASE WHEN jsonb_typeof(w.data->'publicLatitude')='number' AND jsonb_typeof(w.data->'publicLongitude')='number' THEN 6371*2*asin(least(1.0,sqrt(power(sin(radians((w.data->>'publicLatitude')::float8-${origin.latitude})/2),2)+cos(radians(${origin.latitude}))*cos(radians((w.data->>'publicLatitude')::float8))*power(sin(radians((w.data->>'publicLongitude')::float8-${origin.longitude})/2),2)))) ELSE NULL END`
    : Prisma.sql`NULL::float8`;
  const filters = [
    Prisma.sql`w."tenantId"=${tenantId} AND w.collection='WORKER_PROFILES' AND w.status IN ('AVAILABLE','BUSY') AND w."publicAt" IS NOT NULL AND u.status='ACTIVE' AND u.role='BLUE_COLLAR_WORKER' AND d.verification<>'SUSPENDED' AND (d.verification='VERIFIED' OR p."listingContentHash" IS NOT NULL)`,
  ];
  if (q.exclude) {
    const excluded = q.exclude.split(",").filter(Boolean).slice(0, 100);
    if (excluded.length)
      filters.push(Prisma.sql`w."ownerId" NOT IN (${Prisma.join(excluded)})`);
  }
  if (q.item) filters.push(Prisma.sql`w.id=${q.item}`);
  else filters.push(Prisma.sql`w.id=(SELECT canonical.id FROM "WorkspaceItem" canonical WHERE canonical."tenantId"=w."tenantId" AND canonical."ownerId"=w."ownerId" AND canonical.collection='WORKER_PROFILES' AND canonical.status IN ('AVAILABLE','BUSY') AND canonical."publicAt" IS NOT NULL ORDER BY canonical."createdAt" ASC,canonical.id ASC LIMIT 1)`);
  if (q.q){const terms=await catalogueSearchValues(tenantId,"TRADE",[q.q],database);filters.push(Prisma.sql`(concat_ws(' ',u."fullName",w.description,w.data->>'trade',w.data->>'skillLevel',w.data->>'city',w.data->>'state',w.data->>'locality') ILIKE ${"%" + q.q + "%"} OR EXISTS(SELECT 1 FROM "ProfileChoice" pc JOIN "MasterItem" m ON m.id=pc."masterId" AND m."tenantId"=w."tenantId" AND m.kind='TRADE' WHERE pc."profileId"=d.id AND pc.field IN ('trade','additionalTrades') AND (m.name ILIKE ${"%"+q.q+"%"} OR m.code IN (${Prisma.join(terms)}) OR m.name IN (${Prisma.join(terms)}))))`);}
  let selectedTrades=q.trade;
  if(q.tradeGroup){const rows=await catalogueRows(tenantId,["TRADE"],{includeInactive:true},database);const groupRows=rows.filter(row=>workerTradeGroup(row.code)?.code===q.tradeGroup);const chosen=q.trade.length?await catalogueSearchValues(tenantId,"TRADE",q.trade,database):null;selectedTrades=groupRows.filter(row=>!chosen||[row.id,row.code,row.name,...row.aliases].some(value=>chosen.some(term=>term.toLowerCase()===value.toLowerCase()))).map(row=>row.id);if(!selectedTrades.length)filters.push(Prisma.sql`false`);}
  if (selectedTrades.length){const values=await catalogueSearchValues(tenantId,"TRADE",selectedTrades,database);const terms=Prisma.join(values.map(value=>value.toLowerCase()));filters.push(Prisma.sql`(lower(w.data->>'trade') IN (${terms}) OR EXISTS(SELECT 1 FROM "ProfileChoice" pc JOIN "MasterItem" m ON m.id=pc."masterId" AND m."tenantId"=w."tenantId" AND m.kind='TRADE' WHERE pc."profileId"=d.id AND pc.field IN ('trade','additionalTrades') AND (lower(m.id) IN (${terms}) OR lower(m.code) IN (${terms}) OR lower(m.name) IN (${terms}))))`);}
  if (q.country) filters.push(Prisma.sql`w.data->>'countryCode'=${q.country}`);
  if (!q.item && q.place.length) filters.push(Prisma.sql`(${Prisma.join(q.place.map(p=>Prisma.sql`(
    ${p.country?Prisma.sql`coalesce(w.data->>'countryCode','IN')=${p.country} AND`:Prisma.empty}
    ${p.kind==="city"&&p.context?Prisma.sql`(nullif(trim(w.data->>'state'),'') IS NULL OR lower(w.data->>'state')=lower(${p.context})) AND`:Prisma.empty}
    ${p.kind==="state"?Prisma.sql`lower(w.data->>'state')=lower(${p.value})`:p.kind==="locality"?Prisma.sql`lower(w.data->>'locality')=lower(${p.value})`:Prisma.sql`(lower(w.data->>'city') IN (${Prisma.join(discoveryPlaceNames(p).map(name=>name.toLowerCase()))}) OR lower(w.data->>'county')=lower(${p.value}) OR
      EXISTS(SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(w.data->'serviceAreas')='array' THEN w.data->'serviceAreas' ELSE '[]'::jsonb END) area WHERE lower(area)=lower(${p.value})))`})`)," OR ")})`);
  if (explicitCity)
    filters.push(
      Prisma.sql`lower(w.data->>'city') IN (${Prisma.join(discoveryCityNames(explicitCity,q.country).map(name=>name.toLowerCase()))})`,
    );
  if (q.travel) filters.push(Prisma.sql`p.travel=${q.travel === "1"}`);
  if (q.experience != null)
    filters.push(Prisma.sql`p."yearsExperience">=${q.experience}`);
  if (q.rating != null)
    filters.push(Prisma.sql`coalesce(r.rating,0)>=${q.rating}`);
  const quotedRate=q.rateBasis?Prisma.sql`coalesce(CASE WHEN p."rateType"=${q.rateBasis} AND p.rate>0 ${q.currency?Prisma.sql`AND p.currency=${q.currency}`:Prisma.empty} THEN p.rate END,(SELECT CASE WHEN jsonb_typeof(charge->'amount')='number' THEN (charge->>'amount')::float8 END FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p.rates)='array' THEN p.rates ELSE '[]'::jsonb END) charge WHERE charge->>'basis'=${q.rateBasis} AND CASE WHEN jsonb_typeof(charge->'amount')='number' THEN (charge->>'amount')::float8 END>0 ${q.currency?Prisma.sql`AND charge->>'currency'=${q.currency}`:Prisma.empty} LIMIT 1))`:Prisma.sql`p.rate`;
  if(q.rateBasis)filters.push(Prisma.sql`${quotedRate} IS NOT NULL`);
  if (q.minPrice != null) filters.push(Prisma.sql`${quotedRate}>=${q.minPrice}`);
  if (q.maxPrice != null) filters.push(Prisma.sql`${quotedRate}<=${q.maxPrice}`);
  if (q.currency&&!q.rateBasis) filters.push(Prisma.sql`p.currency=${q.currency}`);
  const busy = Prisma.sql`(coalesce(p."availabilityPreference",'Available Now')='Busy' OR EXISTS(SELECT 1 FROM "SkilledWorkerService" s WHERE s."tenantId"=w."tenantId" AND s."workerId"=u.id AND s.status IN ('ACCEPTED','EN_ROUTE','ARRIVED')))`;
  if (q.availability)
    filters.push(q.availability === "BUSY" ? busy : Prisma.sql`NOT (${busy})`);
  const relevance = q.q
    ? Prisma.sql`CASE WHEN w.data->>'trade' ILIKE ${q.q} THEN 0 WHEN u."fullName" ILIKE ${"%" + q.q + "%"} THEN 1 ELSE 2 END`
    : Prisma.sql`0`;
  const preferred=usePreference?[...new Set([q.nearCity,q.nearCounty].filter((name):name is string=>Boolean(name)).flatMap(name=>discoveryCityNames(name,q.nearCountry,q.nearState)))]:[];
  const region=preferred.length?Prisma.sql`CASE WHEN lower(w.data->>'city') IN (${Prisma.join(preferred.map(name=>name.toLowerCase()))}) ${q.nearCountry?Prisma.sql`AND coalesce(w.data->>'countryCode','IN')=${q.nearCountry}`:Prisma.empty} ${q.nearState?Prisma.sql`AND (nullif(trim(w.data->>'state'),'') IS NULL OR lower(w.data->>'state')=lower(${q.nearState}))`:Prisma.empty} THEN 0 ELSE 1 END`:Prisma.sql`0`;
  const base = Prisma.sql`SELECT ${relevance} AS relevance,p.travel,w.id,w.title,w.description,w.data,u.id AS "workerId",u."profileLogoUrl" AS photo,u.phone,${distance} AS distance,${busy} AS busy,${quotedRate} AS rate,p.currency,p."rateType",p.rates,p."workerType",p."teamSize",p."availabilityPreference" AS availability,p.radius,(SELECT pc."masterId" FROM "ProfileChoice" pc WHERE pc."profileId"=d.id AND pc.field='trade' LIMIT 1) AS "tradeId",coalesce(r.rating,0) AS rating,p."yearsExperience",w."createdAt",${region} AS region FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" JOIN "DomainProfile" d ON d."userId"=u.id AND d.role='BLUE_COLLAR_WORKER' JOIN "WorkerProfile" p ON p."profileId"=d.id LEFT JOIN LATERAL (SELECT avg(stars)::float8 AS rating FROM "AdvertiserReview" WHERE "tenantId"=w."tenantId" AND "advertiserId"=u.id AND "hiddenAt" IS NULL) r ON true WHERE ${Prisma.join(filters, " AND ")}`;
  const radius =
    q.radius != null ? Prisma.sql`distance<=${q.radius}` : Prisma.sql`true`;
  const sort = ["price-asc", "price-low"].includes(q.sort)
    ? Prisma.sql`rate ASC NULLS LAST`
    : ["price-desc", "price-high"].includes(q.sort)
      ? Prisma.sql`rate DESC NULLS LAST`
      : q.sort === "newest"
        ? Prisma.sql`"createdAt" DESC`
        : q.sort === "rating"
          ? Prisma.sql`rating DESC`
          : usePreference?Prisma.sql`relevance ASC,region ASC,distance ASC NULLS LAST,busy ASC,travel DESC,rating DESC,"yearsExperience" DESC NULLS LAST`:Prisma.sql`relevance ASC,busy ASC,rating DESC,"createdAt" DESC`;
  type Row = {
    id: string;
    title: string;
    description: string | null;
    data: Prisma.JsonObject;
    workerId: string;
    photo: string | null;
    phone: string | null;
    distance: number | null;
    busy: boolean;
    rate:number|null;currency:string|null;rateType:string|null;rates:Prisma.JsonValue;workerType:string|null;teamSize:number|null;availability:string|null;radius:number|null;tradeId:string|null;
  };
  const queries=[
    database.$queryRaw<Row[]>(
      Prisma.sql`SELECT * FROM (${base}) candidates WHERE ${radius} ORDER BY ${sort},id LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
    ),
    database.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`SELECT count(*) FROM (${base}) candidates WHERE ${radius}`,
    ),
  ] as const;
  const [rows,total]=transaction?await Promise.all(queries):await db.$transaction([...queries]);
  const businesses = await publicBusinessProfiles(
    tenantId,
    "workerProfiles",
    rows.map((row) => row.workerId),
  );
  const allowed = [
    "trade",
    "city",
    "state",
    "countryCode",
    "locality",
    "dailyRate",
    "currency",
    "rateType",
    "yearsExperience",
    "skillLevel",
    "serviceAreas",
  ];
  return {
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.busy ? "BUSY" : "AVAILABLE",
      data: {
        ...Object.fromEntries(
          allowed
            .filter((key) => row.data[key] != null)
            .map((key) => [key, row.data[key]]),
        ),
        advertiserId: row.workerId,
        tradeId:row.tradeId,workerType:row.workerType,teamSize:row.workerType==='Team'?row.teamSize:null,rates:workerRates(row.rates),availability:row.busy?'Busy':row.availability||'Available Now',radius:row.radius,
        dailyRate:row.rate,currency:q.rateBasis&&q.currency?q.currency:row.currency,rateType:q.rateBasis??row.rateType,
        availableNow: !row.busy,
        profileLogoUrl: row.photo,
        hasPhone: Boolean(row.phone) && row.data.publicContactConsent !== false,
        contactPhoneMasked:
          row.data.publicContactConsent !== false
            ? row.phone?.replace(/\d(?=\d{3})/g, "*")
            : undefined,
        ...(row.distance != null
          ? {
              approximateDistanceKm: Math.round(row.distance*10)/10,
              distanceBasis: "Public service area",
            }
          : {}),
        businessProfile: businesses.get(row.workerId),
      },
    })),
    related: [],
    total: Number(total[0]?.count ?? 0),
    page: q.page,
    pageSize: q.limit,
  };
}
