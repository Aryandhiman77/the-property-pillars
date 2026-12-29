import {Prisma} from "@prisma/client";
import {propertyBudgetBoundaries, propertyTypeKey, type PropertyBudgetTier} from "@the-property-pillar/contracts";
import {z} from "zod";
import {findDeliveryCities,getDeliveryCity} from "../locations/delivery-cities.js";
import {listingCountry} from "./listing-geography.js";
import {discoveryPlaceNames} from "../locations/discovery-names.js";

export const squareFeet: Record<string, number> = {SQFT: 1, SQM: 10.7639104167, GAJ: 9, ACRE: 43_560, HECTARE: 107_639.104167};

export function propertyPricePerSqft(data: Record<string, unknown>) {
  if(data.priceMode==="ON_REQUEST")return null;
  const {price, areaValue, areaUnit} = data;
  if (typeof price !== "number" || typeof areaValue !== "number" || areaValue <= 0 || typeof areaUnit !== "string") return null;
  const factor = squareFeet[areaUnit.toUpperCase()];
  const rate = price / (areaValue * factor);
  return rate > 0 && rate <= 1e17 ? rate : null;
}

export function propertyBudgetFilter(tier: PropertyBudgetTier): Prisma.WorkspaceItemWhereInput {
  const {midStarts, luxuryAbove} = propertyBudgetBoundaries;
  const pricePerSqft = tier === "affordable" ? {lt: midStarts}
    : tier === "mid" ? {gte: midStarts, lte: luxuryAbove} : {gt: luxuryAbove};
  return {AND: [
    {data: {path: ["listingIntent"], equals: "SALE"}},
    {data: {path: ["currency"], equals: "INR"}},
    {pricePerSqft},
  ]};
}

const label = z.string().trim().min(1).max(160);
export const placeSchema = z.object({kind: z.enum(["state", "city", "locality"]), value: label, context: label.optional(), country: listingCountry.optional(),cityId:z.string().regex(/^\d{1,12}$/).optional(),exact:z.boolean().optional()}).strict().superRefine((place,ctx)=>{
  if(!place.cityId)return;
  const city=getDeliveryCity(place.cityId),normal=(s:string)=>s.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase();
  if(!city||(place.country&&city.countryCode!==place.country)||(place.kind==="city"&&place.context&&normal(city.region)!==normal(place.context)))ctx.addIssue({code:"custom",path:["cityId"],message:"Choose a city in the selected country and region."});
  if(city&&place.kind==="city"&&!discoveryPlaceNames({value:city.name,exact:true}).some(name=>normal(name)===normal(place.value)))ctx.addIssue({code:"custom",path:["cityId"],message:"The city name does not match the selected city."});
});
export const placeQuery = z.preprocess((input) => {
  if (input === undefined) return [];
  return (Array.isArray(input) ? input : [input]).map((value: unknown) => {
    if (typeof value !== "string" || value.length > 600) return null;
    try {return JSON.parse(value) as unknown;} catch {return null;}
  });
}, z.array(placeSchema).max(8));

type Place = z.infer<typeof placeSchema>;
const same = (field: string, value: string): Prisma.WorkspaceItemWhereInput => ({
  OR: [...new Set([value, value.normalize("NFD").replace(/\p{Mark}/gu, "")])].map((form) => ({
    data: {path: [field], string_starts_with: form, string_ends_with: form, mode: "insensitive"},
  })),
});

export function propertyTypeFilter(type: string): Prisma.WorkspaceItemWhereInput {
  const key = propertyTypeKey(type);
  return {OR: [
    {data: {path: ["propertyType"], equals: key}},
    same("propertyType", key.replaceAll("_", " ")),
    same("propertyType", key.replaceAll("_", "-")),
    ...(key === "APARTMENT" ? [same("propertyType", "Flat"), same("propertyType", "Apartment / Flat")] : []),
  ]};
}

export function placeFilter(place: Place, collection: string): Prisma.WorkspaceItemWhereInput {
  const {kind, value, country, context} = place;
  const cityName = kind === "city" ? value : kind === "locality" ? context : undefined;
  const normal=(s:string)=>s.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase();
  const exactNames=discoveryPlaceNames(place).map(normal);
  const relatedCityIds = place.cityId?[place.cityId]:cityName ? findDeliveryCities(cityName, country, kind === "city" ? context : undefined).filter(city=>(!context||kind!=="city"||normal(city.region)===normal(context))&&(!place.exact||exactNames.includes(normal(city.name)))).map(({id}) => id) : [];
  const countryCondition: Prisma.WorkspaceItemWhereInput[] = country ? [{OR: [
    {data: {path: ["countryCode"], equals: country}},
    ...(country === "IN" ? [{data: {path: ["countryCode"], equals: Prisma.AnyNull}}] : []),
  ]}] : [];
  const field = kind === "state" ? "state" : kind === "city" ? "city" : "locality";
  const contextCondition:Prisma.WorkspaceItemWhereInput[] = context ? [kind==="city"?{OR:[same("state",context),{data:{path:["state"],equals:Prisma.AnyNull}},{data:{path:["state"],equals:""}}]}:same("city",context)] : [];
  const locationMatch:Prisma.WorkspaceItemWhereInput = kind==="city"?{OR:discoveryPlaceNames(place).map(name=>same("city",name))}:same(field,value);
  if (collection === "properties" || collection === "jobs" || collection === "builderProjects") {
    const legacy=place.cityId?{AND:[{OR:[{data:{path:["placeCityId"],equals:Prisma.AnyNull}},{data:{path:["placeCityId"],equals:""}}]},locationMatch]}:locationMatch;
    return {AND: [...countryCondition,...contextCondition, {OR: [legacy, ...(kind === "city" ? relatedCityIds.map((id) => ({data: {path: ["placeCityId"], equals: id}})) : [])]}]};
  }
  if (collection === "materialProducts" && cityName) {
    return {OR: [{data: {path: ["deliveryCities"], array_contains: [cityName]}},
      ...relatedCityIds.map((id) => ({data: {path: ["deliveryCityIds"], array_contains: [id]}}))]};
  }
  if (cityName) return {AND: [...countryCondition,...contextCondition, {OR: discoveryPlaceNames({...place,value:cityName,context:kind==="city"?context:undefined}).flatMap(name=>[same("city",name),{data:{path:["citiesServed"],array_contains:[name]}},{data:{path:["serviceAreas"],array_contains:[name]}}])}]};
  return {AND: [...countryCondition,...contextCondition, same(field, value)]};
}

export const directoryFacets: Record<string, Record<string, string>> = {
  properties: {propertyType: "propertyType", localityName: "locality", projectName: "projectOrSociety", bedrooms:"bedrooms", construction:"constructionStatus", parking:"parking", furnishing:"furnishing", powerBackup:"powerBackup", unit:"areaUnit", intent:"listingIntent", city:"city", currency:"currency"}, dealers: {city:"city", served:"citiesServed"}, materials: {city:"deliveryCities", category:"category", currency:"currency", brand: "brand", availability: "availabilityStatus"},
  professionals: {city:"city", served:"citiesServed", experience:"yearsExperience", serviceType: "serviceType"}, workers: {trade: "trade"}, jobs: {employment: "employmentType", workMode: "workMode"},
  projects: {projectType: "projectType"},
};
