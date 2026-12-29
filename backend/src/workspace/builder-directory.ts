import {z} from "zod";
import type {Prisma} from "@prisma/client";
import {businessSpecialisationLabel,businessSpecialisationLabels,normalizeLocationSearchInput} from "@the-property-pillar/contracts";
import {workspacePrisma as db} from "./db.js";
import {publicBuilderCardDetails} from "../profiles/dealer-cards.js";
import {publicBuilderWhere} from "./builder-visibility.js";
import {publicProjectWhere} from "../projects/public-visibility.js";
import {placeQuery} from "./search-filters.js";
import {defaultDiscoveryPlaces,discoveryPreferenceShape} from "./discovery-order.js";
import {discoveryPlaceNames} from "../locations/discovery-names.js";

const text=z.string().trim().max(160).optional();
export const builderQuery=z.preprocess(input=>normalizeLocationSearchInput(input,"builders"),z.object({
  ...discoveryPreferenceShape, q:z.string().trim().max(120).default(""),country:text,place:placeQuery,
  specialization:z.preprocess(value=>value===undefined?[]:Array.isArray(value)?value:[value],z.array(z.string().trim().min(1).max(160)).max(100)),
  featured:z.literal("1").optional(),verified:z.literal("1").optional(),
  page:z.coerce.number().int().min(1).max(100000).default(1),limit:z.coerce.number().int().min(1).max(100).default(24),
}));
type Query=z.infer<typeof builderQuery>;
const clean=(value:unknown)=>typeof value==="string"?value.trim():"";
const unique=(values:unknown[])=>[...new Set(values.map(clean).filter(Boolean))];
const key=(value:string)=>value.trim().toLocaleLowerCase();
const same=(values:string[],value?:string)=>!value||values.some(item=>key(item)===key(value));

export async function loadBuilderDirectory(tenantId:string,client:Prisma.TransactionClient=db){
  const projectSelect={id:true,cityName:true,localityName:true,country:{select:{code:true}},state:{select:{name:true}}} as const;
  const [users,propertyMarkets]=await Promise.all([client.user.findMany({where:publicBuilderWhere(tenantId),orderBy:[{createdAt:"desc"},{id:"asc"}],select:{
    id:true,fullName:true,profileLogoUrl:true,profileLocation:true,featuredAt:true,createdAt:true,
    domainProfiles:{where:{role:"BUILDER"},select:{verification:true,
      choices:{select:{field:true,master:{select:{name:true,code:true,parent:{select:{name:true,parent:{select:{code:true}}}}}}}},
      builderProfile:{select:{brandName:true,legalName:true,about:true,establishedYear:true,localityText:true,specializations:true,
        projects:{where:publicProjectWhere(tenantId),select:projectSelect}}}}},
    ownedItems:{where:{tenantId,status:"PUBLISHED",publicAt:{not:null},collection:"BUILDER_PROJECTS",builderProject:publicProjectWhere(tenantId)},select:{id:true,builderProject:{select:{...projectSelect,publication:true}}}},
  }}),client.$queryRaw<{ownerId:string;count:number;markets:Record<string,unknown>[]}[]>`
    SELECT w."ownerId",COUNT(*)::int AS count,
      jsonb_agg(DISTINCT jsonb_build_object('countryCode',w.data->>'countryCode','state',w.data->>'state','city',w.data->>'city','locality',w.data->>'locality')) AS markets
    FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" AND u."tenantId"=w."tenantId"
    WHERE w."tenantId"=${tenantId} AND w.collection='PROPERTIES' AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL AND u.role='BUILDER' AND u.status='ACTIVE'
    GROUP BY w."ownerId"`]);
  const byOwner=new Map(propertyMarkets.map(row=>[row.ownerId,row]));
  return users.map(user=>{
    const profile=user.domainProfiles[0],details=profile?.builderProfile,properties=byOwner.get(user.id)?.markets??[];
    const projects=[...new Map([...(details?.projects??[]),...user.ownedItems.flatMap(item=>item.builderProject?.publication==="PUBLISHED"?[item.builderProject]:[])].map(project=>[project.id,project])).values()];
    const choices=(fields:string[])=>profile?.choices.filter(choice=>fields.includes(choice.field))??[];
    const countries=unique([...properties.map(data=>clean(data.countryCode)||"IN"),...projects.map(project=>project.country?.code??"IN"),...choices(["country","countries"]).map(choice=>choice.master.code)]);
    const states=unique([...properties.map(data=>data.state),...projects.map(project=>project.state?.name),...choices(["state","states"]).map(choice=>choice.master.name)]);
    const serviceCities=unique([...properties.map(data=>data.city),...projects.map(project=>project.cityName),...choices(["city","cities"]).map(choice=>choice.master.name)]);
    const serviceAreas=unique([details?.localityText,...properties.map(data=>data.locality),...projects.map(project=>project.localityName)]);
    const markets=[...properties.map(data=>({city:clean(data.city),state:clean(data.state),country:clean(data.countryCode)||"IN",area:clean(data.locality)})),
      ...projects.map(project=>({city:project.cityName??"",state:project.state?.name??"",country:project.country?.code??"IN",area:project.localityName??""})),
      ...choices(["city","cities"]).map(choice=>({city:choice.master.name,state:choice.master.parent?.name??"",country:choice.master.parent?.parent?.code??(countries.length===1?countries[0]! :""),area:choice.field==="city"?clean(details?.localityText):""}))];
    return {id:user.id,name:clean(details?.brandName)||user.fullName,representative:user.fullName,legalName:clean(details?.legalName),about:clean(details?.about),
      logo:user.profileLogoUrl,location:serviceCities[0]||user.profileLocation||undefined,countries,states,serviceCities,serviceAreas,markets,
      specializations:businessSpecialisationLabels("BUILDER",details?.specializations??[]),
      specialty:businessSpecialisationLabels("BUILDER",details?.specializations??[]).join(", ")||undefined,
      verified:profile?.verification==="VERIFIED",featured:Boolean(user.featuredAt),established:details?.establishedYear,
      count:byOwner.get(user.id)?.count??0,cities:serviceCities.length,projects:projects.length,createdAt:user.createdAt.toISOString()};
  });
}
export type BuilderRow=Awaited<ReturnType<typeof loadBuilderDirectory>>[number];
export function matchesBuilder(row:BuilderRow,query:Query,omitSpecialization=false){
  if(query.featured&&!row.featured||query.verified&&!row.verified||!same(row.countries,query.country))return false;
  if(query.q&&![row.name,row.representative,row.legalName,row.about,...row.serviceCities,...row.serviceAreas,...row.specializations].some(value=>key(value).includes(key(query.q))))return false;
  if(!omitSpecialization&&query.specialization.length&&!query.specialization.some(value=>same(row.specializations,businessSpecialisationLabel("BUILDER",value))))return false;
  const places=query.place.length?query.place:defaultDiscoveryPlaces(query);
  return !places.length||places.some(place=>row.markets.some(market=>(!place.country||key(market.country)===key(place.country))&&(place.kind==="state"?key(market.state)===key(place.value):place.kind==="locality"?key(market.area)===key(place.value):discoveryPlaceNames(place).some(name=>key(market.city)===key(name))&&(!market.state||!place.context||key(market.state)===key(place.context)))));
}
export async function searchBuilders(tenantId:string,query:Query){
  const all=await loadBuilderDirectory(tenantId),rows=all.filter(row=>matchesBuilder(row,query));
  rows.sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  const selected=rows.slice((query.page-1)*query.limit,query.page*query.limit),cards=await publicBuilderCardDetails(tenantId,selected.map(row=>row.id));
  const specializations:Record<string,number>={};
  for(const row of all.filter(row=>matchesBuilder(row,query,true)))for(const label of row.specializations)specializations[label]=(specializations[label]??0)+1;
  return {items:selected.map(({countries,states,createdAt,markets,...row})=>{void countries;void states;void createdAt;void markets;return {...row,...cards.get(row.id)};}),total:rows.length,page:query.page,pageSize:query.limit,specializations};
}
