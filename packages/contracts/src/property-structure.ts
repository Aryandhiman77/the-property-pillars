import type {CatalogueEntry} from "./catalogue.ts";

/** Browsing projections only: never reparent stored masters or properties. */
export const propertyBrowseDefinitions=[
 {code:"RESIDENTIAL",label:"Residential",types:["APARTMENT","STUDIO_APARTMENT","INDEPENDENT_HOUSE","VILLA","TOWNHOUSE","BUILDER_FLOOR","FARM_HOUSE","SERVICED_APARTMENT","PENTHOUSE"]},
 {code:"COMMERCIAL",label:"Commercial",types:["OFFICE","SHOP","SHOWROOM","COMMERCIAL_BUILDING","BUSINESS_CENTER","CO_WORKING","HOTEL","RESTAURANT_SPACE"]},
 {code:"INDUSTRIAL_LOGISTICS",label:"Industrial and logistics",types:["WAREHOUSE","GODOWN","INDUSTRIAL_SHED","FACTORY","MANUFACTURING_UNIT","LOGISTICS_FACILITY","OTHER_INDUSTRIAL_PROPERTY","INDUSTRIAL"]},
 {code:"PLOT_LAND",label:"Plots and land",types:["RESIDENTIAL_PLOT","COMMERCIAL_PLOT","INDUSTRIAL_PLOT","AGRICULTURAL_LAND","FARM_LAND","INSTITUTIONAL_LAND"]},
 {code:"PG_SHARED",label:"PG and shared living",types:["PAYING_GUEST","CO_LIVING","PRIVATE_ROOM","SHARED_ROOM","STUDENT_HOUSING"]},
] as const;
export const propertyBrowseLabels:Record<string,string>={OFFICE:"Office Space",SHOP:"Retail Shop",BUSINESS_CENTER:"Business Centre",CO_WORKING:"Co-working Space"};
export const propertyBrowseShortcuts:Record<string,readonly string[]>={RESIDENTIAL:["RESIDENTIAL_PLOT"],COMMERCIAL:["COMMERCIAL_PLOT","INDUSTRIAL_PLOT"]};
export const propertyStructureAdditions=[
 {code:"GODOWN",name:"Godown",parent:"COMMERCIAL"},
 {code:"MANUFACTURING_UNIT",name:"Manufacturing Unit",parent:"COMMERCIAL"},
 {code:"LOGISTICS_FACILITY",name:"Logistics Facility",parent:"COMMERCIAL"},
 {code:"OTHER_INDUSTRIAL_PROPERTY",name:"Other Industrial Property",parent:"COMMERCIAL"},
] as const;
type Row=Pick<CatalogueEntry,"id"|"kind"|"code"|"parentId"|"label"|"active"|"legacyAliasOf">;
export function propertyBrowsingGroups(rows:readonly Row[]){
 const roots=new Map(rows.filter(row=>row.kind==="PROPERTY_CATEGORY").map(row=>[row.id,row.code]));
 const groups=propertyBrowseDefinitions.map(group=>({code:group.code as string,label:group.label as string,types:rows.filter(row=>row.kind==="PROPERTY_TYPE"&&row.active&&!row.legacyAliasOf&&(
  (group.types as readonly string[]).includes(row.code)||
  !propertyBrowseDefinitions.some(def=>(def.types as readonly string[]).includes(row.code))&&roots.get(row.parentId??"")===group.code
 )).sort((a,b)=>{const list=group.types as readonly string[];return (list.indexOf(a.code)<0?999:list.indexOf(a.code))-(list.indexOf(b.code)<0?999:list.indexOf(b.code));})}));
 for(const root of rows.filter(row=>row.kind==="PROPERTY_CATEGORY"&&row.active&&!groups.some(group=>group.code===row.code))){
  const types=rows.filter(row=>row.kind==="PROPERTY_TYPE"&&row.active&&!row.legacyAliasOf&&row.parentId===root.id);
  if(root.code==="INDUSTRIAL"){groups.find(group=>group.code==="INDUSTRIAL_LOGISTICS")?.types.push(...types.filter(row=>!groups.some(group=>group.types.some(item=>item.id===row.id))));}
  else groups.push({code:root.code,label:root.label,types});
 }
 return groups.filter(group=>group.types.length);
}
export function isSharedLiving(data:Record<string,unknown>){return data.propertyCategory==="PG_SHARED"||["PAYING_GUEST","CO_LIVING","PRIVATE_ROOM","SHARED_ROOM","STUDENT_HOUSING"].includes(String(data.propertyType??"").toUpperCase().replace(/[\s-]+/g,"_"));}
export function sharedLivingRental(data:Record<string,unknown>){return isSharedLiving(data)&&["RENT","LEASE"].includes(String(data.listingIntent));}
