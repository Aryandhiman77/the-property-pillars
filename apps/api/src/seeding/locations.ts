import {allDeliveryCities, getDeliveryCityCentre} from "../locations/delivery-cities.js";
import {prisma} from "../database/prisma.js";
import {ensureCatalog,masterSeed,masterCode} from "../profiles/masters.js";

/** Populate canonical country -> state -> city options without a third-party API. */
export async function seedLocationCatalog(tenantId: string, countries = ["IN"]) {
  await ensureCatalog(tenantId);
  const rows=new Map<string, ReturnType<typeof masterSeed> & {latitude?:number;longitude?:number}>();
  for(const city of allDeliveryCities().filter(c=>countries.includes(c.countryCode))){
    const country=masterSeed(tenantId,"COUNTRY",city.countryCode,city.countryCode==="IN"?"India":city.countryCode);
    const state=masterSeed(tenantId,"STATE",city.countryCode+"-"+masterCode(city.region||city.name),city.region||city.name,country.id);
    const place=masterSeed(tenantId,"CITY",city.id,city.name,state.id);
    rows.set(country.id,country);rows.set(state.id,state);rows.set(place.id,{...place,...getDeliveryCityCentre(city.id)});
  }
  let created=0;
  for(const kind of ["COUNTRY","STATE","CITY"]) {
    const items=[...rows.values()].filter(row=>row.kind===kind);
    for(let i=0;i<items.length;i+=500)created+=(await prisma.masterItem.createMany({data:items.slice(i,i+500),skipDuplicates:true})).count;
  }
  return {created,cities:[...rows.values()].filter(r=>r.kind==="CITY").length};
}

