import {Prisma} from "@prisma/client";
import {z} from "zod";
import {workspacePrisma} from "./db.js";
import {discoveryPreferenceShape,defaultDiscoveryPlaces} from "./discovery-order.js";
import {placeQuery,placeFilter} from "./search-filters.js";

export const propertyFacetQuery=z.object({
  ...discoveryPreferenceShape,
  place:placeQuery,
  field:z.enum(["localityName","projectName","builderName","propertyType"]),
  q:z.string().trim().max(160).default(""),
  cursor:z.coerce.number().int().min(0).max(1000000).default(0),
  limit:z.coerce.number().int().min(1).max(100).default(20),
  city:z.string().trim().max(120).optional(),
  country:z.string().regex(/^[A-Z]{2}$/).optional(),
  intent:z.enum(["SALE","RENT","LEASE"]).optional(),
});
type PropertyScope=Omit<z.infer<typeof propertyFacetQuery>,"field"|"q"|"cursor"|"limit">;
async function publishedScope(tenantId:string,input:PropertyScope) {
  const places=input.place.length?input.place:defaultDiscoveryPlaces(input);
  const ids=places.length?(await workspacePrisma.workspaceItem.findMany({where:{tenantId,collection:"PROPERTIES",status:"PUBLISHED",publicAt:{not:null},OR:places.map(place=>placeFilter(place,"properties"))},select:{id:true}})).map(row=>row.id):null;
  return Prisma.sql`w."tenantId"=${tenantId} AND w.collection='PROPERTIES'
    AND w.status='PUBLISHED' AND w."publicAt" IS NOT NULL
    ${input.intent?Prisma.sql`AND COALESCE(p."transactionType",w.data->>'listingIntent')=${input.intent}`:Prisma.empty}
    ${input.country?Prisma.sql`AND COALESCE(w.data->>'countryCode','IN')=${input.country}`:Prisma.empty}
    ${input.city?Prisma.sql`AND strpos(lower(concat_ws(' ',p."cityName",p."localityName",w.data->>'city',w.data->>'locality')),lower(${input.city}))>0`:Prisma.empty}
    ${ids?ids.length?Prisma.sql`AND w.id IN (${Prisma.join(ids)})`:Prisma.sql`AND false`:Prisma.empty}`;
}

export async function propertyAmenityOptions(tenantId:string,input:PropertyScope) {
  return workspacePrisma.$queryRaw<{code:string;name:string;count:number}[]>(Prisma.sql`
    SELECT m.code,m.name,COUNT(DISTINCT w.id)::int AS count
    FROM "WorkspaceItem" w LEFT JOIN "Property" p ON p.id=w.id
    JOIN "MasterItem" m ON m."tenantId"=w."tenantId" AND m.kind='AMENITY' AND m.active
      AND (EXISTS(SELECT 1 FROM "PropertyAmenity" a WHERE a."propertyId"=w.id AND a."masterId"=m.id)
        OR (CASE WHEN jsonb_typeof(w.data->'amenities')='array' THEN w.data->'amenities' ELSE '[]'::jsonb END) ? m.code)
    WHERE ${await publishedScope(tenantId,input)} GROUP BY m.id,m.code,m.name ORDER BY m.name,m.code
  `);
}

export async function propertyFacetOptions(tenantId:string,input:z.infer<typeof propertyFacetQuery>) {
  const rawType=Prisma.sql`upper(regexp_replace(trim(w.data->>'propertyType'),'[[:space:]_-]+','_','g'))`;
  const expression=input.field==="localityName"
    ? Prisma.sql`COALESCE(NULLIF(p."localityName",''),NULLIF(w.data->>'locality',''),w.data->>'localityName')`
    : input.field==="projectName"
      ? Prisma.sql`COALESCE(NULLIF(j.name,''),NULLIF(w.data->>'projectOrSociety',''),w.data->>'projectName')`
      : input.field==="propertyType"
        ? Prisma.sql`CASE WHEN ${rawType} IN ('APARTMENT','FLAT','APARTMENT_/_FLAT','APARTMENT/FLAT') THEN 'APARTMENT' ELSE ${rawType} END`
        : Prisma.sql`b."brandName"`;
  const rows=await workspacePrisma.$queryRaw<{value:string;count:number}[]>(Prisma.sql`
    SELECT trim(${expression}) AS value,COUNT(DISTINCT w.id)::int AS count
    FROM "WorkspaceItem" w
    LEFT JOIN "Property" p ON p.id=w.id
    LEFT JOIN "BuilderProfile" b ON b."profileId"=p."builderProfileId"
    LEFT JOIN "BuilderProject" j ON j.id=p."projectId"
    WHERE ${await publishedScope(tenantId,input)}
      AND length(trim(${expression})) BETWEEN 1 AND 160
      AND strpos(lower(${expression}),lower(${input.field==="propertyType"&&/^(flat|apartment)(\s*\/\s*flat)?$/i.test(input.q)?"APARTMENT":input.q}))>0
    GROUP BY trim(${expression}) ORDER BY value LIMIT ${input.limit+1} OFFSET ${input.cursor}
  `);
  const page=rows.slice(0,input.limit);
  return {items:page.map(row=>row.value),counts:Object.fromEntries(page.map(row=>[row.value,row.count])),next:rows.length>input.limit?input.cursor+input.limit:null};
}
