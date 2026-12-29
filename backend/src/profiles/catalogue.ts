import type {MasterItem,Prisma} from "@prisma/client";
import {legacyCatalogueCodes,catalogueKinds,catalogueModules,catalogueSemantics,catalogueSlug,catalogueKey,catalogueLabel,catalogueMatches,catalogueSupports,materialCategories,parentKind,type MasterKind,type CatalogueMetadata,type CatalogueEntry,type CatalogueModule} from "@the-property-pillar/contracts";
import {prisma} from "../database/prisma.js";
import {ApiError} from "../utils/api-error.js";
import {propertyBrowseLabels} from "@the-property-pillar/contracts";
import {workerTradeAliases} from "@the-property-pillar/contracts";
import {materialGroupForCategory} from "@the-property-pillar/contracts";
import {recruitmentCategory,recruitmentCategoryLabel} from "@the-property-pillar/contracts";
import {readCatalogueMetadata,isCatalogueKind} from "./catalogue-metadata.js";

export const catalogueOptionKinds=[...catalogueKinds,"AMENITY","AREA_UNIT","MATERIAL_UNIT","QUALIFICATION","BRAND"] as const;
export type CatalogueScope={country?:string;purpose?:string;locale?:string;includeInactive?:boolean;parentIds?:string[];exact?:boolean};
function aliases(row:Pick<MasterItem,"kind"|"code">,metadata:CatalogueMetadata){
 const preset=row.kind==="MATERIAL_CATEGORY"?materialCategories.find(entry=>entry.value===row.code)?.aliases??[]:row.kind==="PROPERTY_TYPE"&&row.code==="APARTMENT"?["Flat","Apartment","Residential Apartment"]:[];
 return [...new Set([...(metadata.aliases??[]),...preset,...(row.kind==="JOB_CATEGORY"?recruitmentCategory(row.code)?.legacyNames??[]:[]),...(row.kind==="JOB_CATEGORY"&&recruitmentCategory(row.code)?[recruitmentCategory(row.code)!.name]:[]),...(row.kind==="TRADE"?workerTradeAliases(row.code):[]),...row.kind==="PROPERTY_TYPE"&&propertyBrowseLabels[row.code]?[propertyBrowseLabels[row.code]!]:[]])];
}
export function projectCatalogueRow(row:Pick<MasterItem,"id"|"kind"|"code"|"name"|"parentId"|"active"|"sortOrder"|"imageUrl"|"catalogue"|"createdAt"|"updatedAt">,locale="en"){
 const metadata=readCatalogueMetadata(row.catalogue),name=row.name;
 const browseName=row.kind==="JOB_CATEGORY"?recruitmentCategoryLabel(row.code,name):row.kind==="PROPERTY_TYPE"&&name.toUpperCase().replace(/[\s-]+/g,"_")===row.code?propertyBrowseLabels[row.code]??name:name;
 const translations:NonNullable<CatalogueMetadata["translations"]>=metadata.translations??{};
 return {id:row.id,kind:row.kind as MasterKind,code:row.code,parentId:row.parentId,name:row.name,active:row.active,sortOrder:row.sortOrder,imageUrl:row.imageUrl,catalogue:metadata,label:catalogueLabel({name:browseName,translations},locale),slug:metadata.slug||catalogueSlug(row.code),description:translations[locale]?.description??metadata.description??"",icon:metadata.icon??null,
  legacyAliasOf:isCatalogueKind(row.kind)?legacyCatalogueCodes[row.kind]?.[row.code]:undefined,
  materialGroup:row.kind==="MATERIAL_CATEGORY"?materialGroupForCategory(row.code,metadata.materialGroup):undefined,
  modules:Object.entries(catalogueModules).filter(([,kinds])=>(kinds as readonly string[]).includes(row.kind)).map(([module])=>module as CatalogueModule),
  semantic:isCatalogueKind(row.kind)?catalogueSemantics[row.kind]:"attribute" as const,aliases:aliases(row,metadata),supportedCountries:metadata.supportedCountries??[],supportedPurposes:metadata.supportedPurposes??[],applicableFilters:metadata.applicableFilters??[],applicableFormFields:metadata.applicableFormFields??[],translations,
  createdAt:row.createdAt.toISOString(),updatedAt:row.updatedAt.toISOString()};
}
/** All runtime surfaces read the same tenant dictionary, without reseeding or merging it. */
export async function catalogueRows(tenantId:string,kinds:readonly MasterKind[],scope:CatalogueScope={},database:Pick<Prisma.TransactionClient,"masterItem">=prisma){
 const requested=new Set<string>(kinds),parents=kinds.flatMap(kind=>parentKind[kind]?[parentKind[kind]!]:[]);
 const rows=await database.masterItem.findMany({where:{tenantId,kind:{in:[...new Set([...kinds,...parents])]}},orderBy:[{sortOrder:"asc"},{name:"asc"},{id:"asc"}]});
 const byId=new Map(rows.map(row=>[row.id,row]));
 const visible=(row:MasterItem,seen=new Set<string>()):boolean=>{
  if(seen.has(row.id)||(!scope.includeInactive&&!row.active)||!catalogueSupports(readCatalogueMetadata(row.catalogue),scope.country,scope.purpose))return false;
  seen.add(row.id);if(!row.parentId)return true;
  const parent=byId.get(row.parentId);return Boolean(parent&&parent.kind===parentKind[row.kind as MasterKind]&&visible(parent,seen));
 };
 return rows.filter(row=>requested.has(row.kind)&&(!scope.parentIds||row.parentId&&scope.parentIds.includes(row.parentId))&&visible(row)).map(row=>{
  const projected=projectCatalogueRow(row,scope.locale);
  // A broad preset alias cannot shadow a distinct saved material category,
  // including inactive historical categories referenced by existing products.
  if(row.kind==="MATERIAL_CATEGORY")projected.aliases=projected.aliases.filter(alias=>!rows.some(other=>other.kind===row.kind&&other.id!==row.id&&[other.code,other.name].some(key=>catalogueKey(key)===catalogueKey(alias))));
  return projected;
 });
}
export async function catalogueSelection(tenantId:string,kind:MasterKind,key:string,scope:CatalogueScope={},database:Pick<Prisma.TransactionClient,"masterItem">=prisma){
 const rows=await catalogueRows(tenantId,[kind],scope,database);
 return selectCatalogueEntry(rows,key,scope.exact);
}
/** Same ID/code/name/alias precedence for preloaded rows and individual dictionary reads. */
export function selectCatalogueEntry(rows:ReturnType<typeof projectCatalogueRow>[],key:string,exact=false){
 const direct=rows.find(row=>row.id===key||row.code===key)||rows.find(row=>row.name.toLowerCase()===key.toLowerCase());
 if(direct)return direct;
 if(exact)return null;
 const matches=rows.filter(row=>catalogueMatches(row,key)&&!row.legacyAliasOf);
 if(matches.length>1)throw new ApiError(422,"AMBIGUOUS_CATEGORY","Choose the category and its parent from suggestions.");
 return matches[0]??null;
}
/** Backwards-compatible search terms; writes still validate active dictionary references. */
export async function catalogueSearchValues(tenantId:string,kind:MasterKind,keys:string[],database:Pick<Prisma.TransactionClient,"masterItem">=prisma){
 const rows=await catalogueRows(tenantId,[kind],{includeInactive:true},database);
 return [...new Set(keys.flatMap(key=>{const direct=rows.find(row=>row.id===key||row.code===key),matches=direct?[direct]:rows.filter(row=>catalogueMatches(row,key)&&!row.legacyAliasOf);return matches.length===1?[key,matches[0]!.id,matches[0]!.code,matches[0]!.name,...matches[0]!.aliases]:[key];}))];
}
export function isCatalogueEntry(row:ReturnType<typeof projectCatalogueRow>):row is ReturnType<typeof projectCatalogueRow>&CatalogueEntry{return isCatalogueKind(row.kind);}
export async function assertCatalogueAliases(tenantId:string,kind:MasterKind,code:string,name:string,metadata:CatalogueMetadata,parentId?:string|null,exclude?:string){
 if(!isCatalogueKind(kind))return;
 const rows=await prisma.masterItem.findMany({where:{tenantId,kind,parentId:parentId??null,...(exclude?{id:{not:exclude}}:{})}});
 const keys=new Set([code,name,...(metadata.aliases??[])].map(catalogueKey));
 if(rows.filter(row=>(legacyCatalogueCodes[kind]?.[row.code]??row.code)!==(legacyCatalogueCodes[kind]?.[code]??code)).some(row=>[row.code,row.name,...readCatalogueMetadata(row.catalogue).aliases??[]].some(value=>keys.has(catalogueKey(value)))))throw new ApiError(409,"CATEGORY_ALIAS_CONFLICT","This category name or alias is already used under this parent.",{name:["Use a distinct category name and aliases."]});
}
