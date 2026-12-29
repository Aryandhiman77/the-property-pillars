import {Prisma} from "@prisma/client";
import {propertyCategoryCards,propertyBudgetTiers} from "@the-property-pillar/contracts";
import {z} from "zod";
import {workspacePrisma} from "./db.js";
import {defaultDiscoveryPlaces,discoveryPreferenceShape} from "./discovery-order.js";
import {placeFilter,placeQuery,propertyBudgetFilter,propertyTypeFilter} from "./search-filters.js";
import {defaultListingCountry,listingCountry} from "./listing-geography.js";

export const homeBrowseQuery=z.object({...discoveryPreferenceShape,place:placeQuery,country:listingCountry.optional()});
export function homePropertyWhere(tenantId:string,input:z.infer<typeof homeBrowseQuery>):Prisma.WorkspaceItemWhereInput {
 const places=input.place.length?input.place:defaultDiscoveryPlaces({...input,country:undefined});
 const country=input.country;
 const match={data:{path:["countryCode"],equals:country}};
 return {tenantId,collection:"PROPERTIES",status:"PUBLISHED",publicAt:{not:null},AND:[
  ...(places.length?[{OR:places.map(place=>placeFilter(place,"properties"))}]:[]),
  ...(country?[country===defaultListingCountry?{OR:[match,{data:{path:["countryCode"],equals:Prisma.AnyNull}}]}:match]:[]),
 ]};
}
export async function homePropertyCategoryCounts(tenantId:string|null|undefined,input:z.infer<typeof homeBrowseQuery>) {
 const scope=tenantId?homePropertyWhere(tenantId,input):null;
 return Object.fromEntries(await Promise.all(Object.entries(propertyCategoryCards).map(async([key,types])=>[key,scope?await workspacePrisma.workspaceItem.count({where:{AND:[scope,{OR:types.map(propertyTypeFilter)}]}}):0])));
}
export async function homePropertyBudgetCounts(tenantId:string|null|undefined,input:z.infer<typeof homeBrowseQuery>) {
 const scope=tenantId?homePropertyWhere(tenantId,input):null;
 return Object.fromEntries(await Promise.all(propertyBudgetTiers.map(async tier=>[tier,scope?await workspacePrisma.workspaceItem.count({where:{AND:[scope,propertyBudgetFilter(tier)]}}):0])));
}
