import {Prisma} from "@prisma/client";
import {z} from "zod";
import {placeFilter} from "./search-filters.js";
const text=z.string().trim().max(120).optional();
export const discoveryPreferenceShape={nearCity:text,nearCounty:text,nearState:text,nearCountry:z.string().regex(/^[A-Z]{2}$/).optional()};
export type DiscoveryPreference={nearCity?:string;nearCounty?:string;nearState?:string;nearCountry?:string};
export function hasDiscoverySearch(query:Record<string,unknown>) {
  return ["q","city","location","locality","state","country","place","item","advertiser","mCity","mSupplier","builderId"].some(key=>{
    const value=query[key];return value!==undefined&&value!==null&&value!==""&&value!==false&&(!Array.isArray(value)||value.length>0);
  });
}
/** Default discovery is local-only. An explicit place or keyword replaces the default scope. */
export function defaultDiscoveryPlaces(query:DiscoveryPreference&Record<string,unknown>) {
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
