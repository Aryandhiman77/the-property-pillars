import {Prisma} from "@prisma/client";
import {z} from "zod";
import {placeFilter} from "./search-filters.js";
const text=z.string().trim().max(120).optional();
export const discoveryPreferenceShape={nearCity:text,nearCounty:text,nearState:text,nearCountry:z.string().regex(/^[A-Z]{2}$/).optional()};
export type DiscoveryPreference={nearCity?:string;nearCounty?:string;nearState?:string;nearCountry?:string};
export function hasDiscoverySearch(query:Record<string,unknown>) {
  if(typeof query.sort==="string"&&!["match","relevance"].includes(query.sort))return true;
  const ignored=new Set(["nearCity","nearCounty","nearState","nearCountry","nearArea","page","limit","sort","priceCurrency","latitude","longitude","exclude","featured","retry"]);
  return Object.entries(query).some(([key,value])=>!ignored.has(key)&&value!==undefined&&value!==null&&value!==""&&value!==false&&(!Array.isArray(value)||value.length>0));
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
