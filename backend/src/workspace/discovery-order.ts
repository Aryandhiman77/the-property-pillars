import {Prisma} from "@prisma/client";
import {z} from "zod";
import {placeFilter,placeSchema} from "./search-filters.js";
import {discoveryPlaceNames} from "../locations/discovery-names.js";
import {findDeliveryCities,getDeliveryCity,nearbyDeliveryCities} from "../locations/delivery-cities.js";
import {ApiError} from "../utils/api-error.js";
const text=z.string().trim().max(120).optional();
export const discoveryPreferenceShape={nearCity:text,nearCounty:text,nearState:text,nearCountry:z.string().regex(/^[A-Z]{2}$/).optional(),nearCityId:z.string().regex(/^\d{1,12}$/).optional(),locationMode:z.enum(["city","nearby","all"]).optional()};
export type DiscoveryPreference={nearCity?:string;nearCounty?:string;nearState?:string;nearCountry?:string;nearCityId?:string;locationMode?:"city"|"nearby"|"all"};
export function hasDiscoverySearch(query:Record<string,unknown>) {
  if(query.locationMode==="all")return true;
  return ["q","city","location","locality","state","country","place","item","advertiser","mCity","mSupplier","builderId"].some(key=>{
    const value=query[key];return value!==undefined&&value!==null&&value!==""&&value!==false&&(!Array.isArray(value)||value.length>0);
  });
}
/** Default discovery is local-only. An explicit place or keyword replaces the default scope. */
export function defaultDiscoveryPlaces(query:DiscoveryPreference&Record<string,unknown>):z.infer<typeof placeSchema>[] {
  if(query.locationMode==="all")return [];
  if(query.locationMode){
    if(hasDiscoverySearch({...query,q:undefined}))return [];
    const selected=getDeliveryCity(query.nearCityId);
    if(query.nearCityId&&!selected||selected&&((query.nearCountry&&selected.countryCode!==query.nearCountry)||(query.nearState&&selected.region!==query.nearState)))throw new ApiError(422,"INVALID_CITY","Choose a city in the selected country and region.");
    const value=query.nearCity||query.nearCounty||selected?.name;
    if(!value)return [];
    const normal=(value:string)=>value.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase();
    if(selected&&!discoveryPlaceNames({value:selected.name,exact:true}).map(normal).includes(normal(value)))throw new ApiError(422,"INVALID_CITY","The city name does not match the selected city.");
    const exactNames=discoveryPlaceNames({value,country:query.nearCountry,exact:true}).map(normal);
    const matches=findDeliveryCities(value,query.nearCountry,query.nearState).filter(city=>(!query.nearState||normal(city.region)===normal(query.nearState))&&exactNames.includes(normal(city.name)));
    // Legacy preferences may contain only city/country. A unique namesake region
    // identifies the administrative city (e.g. Chandigarh UT, not Tripura).
    // Other same-name towns still require a region or explicit catalogue ID.
    const regional= !query.nearState&&query.nearCountry ? matches.filter(city=>normal(city.name)===normal(city.region)) : [];
    const city=selected||(matches.length===1?matches[0]:regional.length===1?regional[0]:undefined);
    if(!city&&matches.length>1)throw new ApiError(422,"AMBIGUOUS_CITY","Several cities have this name. Choose a city and region from suggestions.");
    if(query.locationMode==="nearby"){
      const nearby=city?nearbyDeliveryCities(city.id):[];
      if(!nearby.length)throw new ApiError(422,"CITY_CENTRE_UNAVAILABLE","Choose a city from suggestions to search nearby areas.");
      return nearby.map(city=>({kind:"city" as const,value:city.name,country:city.countryCode,context:city.region,cityId:city.id,exact:true}));
    }
    return [{kind:"city" as const,value:city?.name||value,country:city?.countryCode||query.nearCountry,context:city?.region||query.nearState,cityId:city?.id,exact:true}];
  }
  if(hasDiscoverySearch(query))return [];
  return [...new Set([query.nearCity,query.nearCounty].map(value=>value?.trim()).filter((value):value is string=>Boolean(value)))].map(value=>({kind:"city" as const,value,country:query.nearCountry,context:query.nearState}));
}
export function preferredCityWhere(query:DiscoveryPreference,collection:string):Prisma.WorkspaceItemWhereInput|null {
  const names=[...new Set([query.nearCity,query.nearCounty].filter((s):s is string=>Boolean(s)))];
  return names.length?{OR:names.map(value=>placeFilter({kind:"city",value,country:query.nearCountry,context:query.nearState},collection))}:null;
}
/** Use id membership to keep rows with missing JSON fields in subsequent tiers. */
export async function preferredPage(tx:Prisma.TransactionClient,where:Prisma.WorkspaceItemWhereInput,preference:Prisma.WorkspaceItemWhereInput,skip:number,take:number,orderBy:Prisma.WorkspaceItemOrderByWithRelationInput[]) {
  const ids=(await tx.workspaceItem.findMany({where:{AND:[where,preference]},select:{id:true}})).map(row=>row.id);
  const local=skip<ids.length?await tx.workspaceItem.findMany({where:{AND:[where,{id:{in:ids}}]},orderBy,skip,take}):[];
  const rest=local.length<take?await tx.workspaceItem.findMany({where:{AND:[where,{id:{notIn:ids}}]},orderBy,skip:Math.max(0,skip-ids.length),take:take-local.length}):[];
  return [...local,...rest];
}
