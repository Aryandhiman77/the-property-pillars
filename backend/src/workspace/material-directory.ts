import {catalogueRows} from "../profiles/catalogue.js";
import {catalogueMatches,materialBrowseGroupCodes} from "@the-property-pillar/contracts";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {materialAvailability,materialPricingTypes,normalizeLocationSearchInput} from "@the-property-pillar/contracts";
import {workspacePrisma as db} from "./db.js";
import {collectionConfigs} from "./config.js";
import {placeQuery} from "./search-filters.js";
import {discoveryCityNames,discoveryPlaceNames} from "../locations/discovery-names.js";
import {hasDiscoverySearch,defaultDiscoveryPlaces,discoveryPreferenceShape} from "./discovery-order.js";

const name=z.string().trim().min(1).max(160);
const multiple=<T extends z.ZodTypeAny>(item:T)=>z.preprocess(value=>value===undefined?[]:Array.isArray(value)?value:[value],z.array(item).max(60));
const specification=z.string().max(500).transform((value,ctx)=>{
  try{return z.object({id:name,value:name}).strict().parse(JSON.parse(value));}
  catch{ctx.addIssue({code:"custom",message:"Choose a valid product specification."});return z.NEVER;}
});
const amount=z.coerce.number().finite().min(0).max(1e15).optional();
export const materialSearchQuery=z.preprocess(input=>normalizeLocationSearchInput(input,"materials"),z.object({
  ...discoveryPreferenceShape,
  q:z.string().trim().max(120).optional(),category:name.optional(),materialGroup:z.enum(materialBrowseGroupCodes).optional(),brand:name.optional(),availability:name.optional(),
  country:z.string().regex(/^[A-Z]{2}$/).optional(),location:name.optional(),city:name.optional(),advertiser:name.optional(),
  nearCity:name.optional(),nearCounty:name.optional(),nearState:name.optional(),nearCountry:z.string().regex(/^[A-Z]{2}$/).optional(),
  place:placeQuery,subcategoryId:name.optional(),
  mCategory:multiple(name),mBrand:multiple(name),mUnit:multiple(name),mAvailability:multiple(z.enum(materialAvailability)),
  mPricing:multiple(z.enum(materialPricingTypes)),mCity:multiple(name),mSupplier:multiple(name),
  mDelivery:multiple(z.enum(["1","0"])),mTax:multiple(z.enum(["1","0"])),mSpec:multiple(specification),
  mQuantity:multiple(z.coerce.number().finite().positive().max(1e15).transform(value=>String(value))),
  featured:z.literal("1").optional(),verifiedSeller:z.literal("1").optional(),hasPhotos:z.literal("1").optional(),
  minPrice:amount,maxPrice:amount,minOrder:amount,maxOrder:amount,
  currency:z.string().regex(/^[A-Z]{3}$/).optional(),priceCurrency:z.string().regex(/^[A-Z]{3}$/).default("INR"),
  sort:z.enum(["match","newest","price-low","price-high"]).default("match"),
  page:z.coerce.number().int().min(1).max(10000).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),
})).superRefine((input,ctx)=>{
  for(const [low,high] of [["minPrice","maxPrice"],["minOrder","maxOrder"]] as const)
    if(input[low]!==undefined&&input[high]!==undefined&&input[low]!>input[high]!)ctx.addIssue({code:"custom",path:[high],message:"Maximum must be at least the minimum."});
  if((input.minPrice!==undefined||input.maxPrice!==undefined||input.sort.startsWith("price-"))&&!input.currency)
    ctx.addIssue({code:"custom",path:["currency"],message:"A currency is required for price filtering or sorting."});
  if((input.minPrice!==undefined||input.maxPrice!==undefined||input.sort.startsWith("price-"))&&new Set(input.mUnit).size!==1)
    ctx.addIssue({code:"custom",path:["mUnit"],message:"Choose one selling unit before comparing material prices."});
});
export type MaterialSearch=z.infer<typeof materialSearchQuery>&{groupCategoryCodes?:string[]};
export async function scopedMaterialCategoryCounts(tenantId:string,input:MaterialSearch) {
  input=await normaliseMaterialCategories(tenantId,input);
  return db.$queryRaw<{code:string;count:number;photo:string|null}[]>(Prisma.sql`${base(tenantId)}
    SELECT b.category AS code,count(*)::int AS count,
      (array_agg(b.data->'mediaUrls'->>0 ORDER BY b."publicAt" DESC,b.id) FILTER (WHERE length(b.data->'mediaUrls'->>0)>0))[1] AS photo
    FROM b WHERE ${scope(input)} GROUP BY b.category`);
}
export const materialFacetRequest=z.object({field:name.regex(/^(mCategory|mBrand|mUnit|mAvailability|mPricing|mCity|mSupplier|mDelivery|mTax|mQuantity|spec:[a-zA-Z0-9_-]{1,150})$/),search:z.string().trim().max(160).default(""),cursor:z.coerce.number().int().min(0).max(1000000).default(0),limit:z.coerce.number().int().min(1).max(100).default(20)});
export type MaterialOption={value:string;label:string;count:number};
const scalarFields={mCategory:"category",mBrand:"brand",mUnit:"unit",mAvailability:"availability",mPricing:"pricing",mSupplier:"ownerId",mDelivery:"delivery",mTax:"tax"} as const;
const labels:Record<string,string>={mCategory:"Material category",mBrand:"Brand",mUnit:"Selling unit",mAvailability:"Availability",mPricing:"Pricing type",mCity:"Location / delivery city",mSupplier:"Supplier"};
const stockLabels:Record<string,string>={IN_STOCK:"In stock",LIMITED_STOCK:"Limited stock",MADE_TO_ORDER:"Made to order",ON_REQUEST:"On request",TEMPORARILY_UNAVAILABLE:"Temporarily unavailable",OUT_OF_STOCK:"Out of stock"};
const pricingLabels:Record<string,string>={FIXED:"Fixed price",RANGE:"Price range",STARTING_FROM:"Starting price",ON_REQUEST:"Price on request"};
const base=(tenantId:string)=>Prisma.sql`WITH b AS (
  SELECT w.id,w.title,w.description,w.status,w.data,w."ownerId",w."publicAt",w."createdAt",
    p."subcategoryId" AS "subcategoryId",
    COALESCE(c.code,NULLIF(trim(w.data->>'category'),'')) AS category,
    COALESCE(c.name,NULLIF(trim(w.data->>'category'),'')) AS "categoryLabel",
    COALESCE(un.code,NULLIF(trim(w.data->>'unit'),'')) AS unit,
    COALESCE(un.name,NULLIF(trim(w.data->>'unit'),'')) AS "unitLabel",
    COALESCE(NULLIF(trim(p.brand),''),NULLIF(trim(w.data->>'brand'),'')) AS brand,
    COALESCE(NULLIF(v."businessName",''),u."fullName") AS supplier,
    CASE WHEN w.status='OUT_OF_STOCK' THEN 'OUT_OF_STOCK' ELSE COALESCE(p.availability,NULLIF(w.data->>'availabilityStatus','')) END AS availability,
    COALESCE(p."pricingType",NULLIF(w.data->>'pricingType',''),CASE WHEN jsonb_typeof(w.data->'indicativePrice')='number' THEN 'FIXED' ELSE 'ON_REQUEST' END) AS pricing,
    COALESCE(p."minPrice",CASE WHEN jsonb_typeof(w.data->'indicativePrice')='number' THEN (w.data->>'indicativePrice')::numeric END) AS "minPrice",
    COALESCE(p."maxPrice",CASE WHEN jsonb_typeof(w.data->'maxPrice')='number' THEN (w.data->>'maxPrice')::numeric END) AS "maxPrice",
    COALESCE(p.currency,NULLIF(w.data->>'currency',''),'INR') AS currency,
    COALESCE(p."minimumQuantity",CASE WHEN jsonb_typeof(w.data->'minimumOrderQuantity')='number' THEN (w.data->>'minimumOrderQuantity')::numeric END) AS quantity,
    CASE COALESCE(p.delivery,CASE WHEN jsonb_typeof(w.data->'deliveryAvailable')='boolean' THEN (w.data->>'deliveryAvailable')::boolean END,v.delivery) WHEN true THEN '1' WHEN false THEN '0' END AS delivery,
    CASE COALESCE(p."includesTax",CASE WHEN jsonb_typeof(w.data->'priceIncludesTax')='boolean' THEN (w.data->>'priceIncludesTax')::boolean END) WHEN true THEN '1' WHEN false THEN '0' END AS tax,
    COALESCE(d.verification::text='VERIFIED',false) AS verified,
    EXISTS(SELECT 1 FROM "BillingEntitlement" e JOIN "BillingOrder" o ON o.id=e."sourceOrderId" AND o.status='CAPTURED'
      WHERE e."tenantId"=w."tenantId" AND e."targetId"=w.id AND e.type='LISTING_FEATURE' AND e.status='ACTIVE'
      AND e."startsAt"<=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AND e."endsAt">(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AND e."revokedAt" IS NULL) AS featured,
    EXISTS(SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(w.data->'mediaUrls')='array' THEN w.data->'mediaUrls' ELSE '[]'::jsonb END) photo
      WHERE length(photo.value)>0 AND photo.value NOT LIKE '%.mp4') AS "hasPhotos",
    COALESCE(w.data->'specifications','{}'::jsonb) AS specifications,
    ARRAY(SELECT DISTINCT trim(place) FROM (
      SELECT w.data->>'city' AS place UNION ALL SELECT w.data->>'cityName'
      UNION ALL SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(w.data->'deliveryCities')='array' THEN w.data->'deliveryCities' ELSE '[]'::jsonb END)
      UNION ALL SELECT m.name FROM "MaterialProductDeliveryArea" a JOIN "MasterItem" m ON m.id=a."placeId" WHERE a."productId"=w.id
      UNION ALL SELECT m.name FROM "ProfileChoice" pc JOIN "MasterItem" m ON m.id=pc."masterId" WHERE pc."profileId"=d.id AND pc.field='city'
    ) places WHERE length(trim(place)) BETWEEN 1 AND 160) AS cities,
    ARRAY(SELECT DISTINCT trim(region) FROM (
      SELECT w.data->>'state' AS region
      UNION ALL SELECT m.name FROM "ProfileChoice" pc JOIN "MasterItem" m ON m.id=pc."masterId" WHERE pc."profileId"=d.id AND pc.field='state'
      UNION ALL SELECT m.name FROM "MaterialProductDeliveryArea" a JOIN "MasterItem" city ON city.id=a."placeId" JOIN "MasterItem" m ON m.id=city."parentId" WHERE a."productId"=w.id
    ) regions WHERE length(trim(region)) BETWEEN 1 AND 160) AS states,
    COALESCE(NULLIF(w.data->>'locality',''),v."localityText") AS locality,
    COALESCE(NULLIF(w.data->>'countryCode',''),(SELECT m.code FROM "ProfileChoice" pc JOIN "MasterItem" m ON m.id=pc."masterId" WHERE pc."profileId"=d.id AND pc.field='country' LIMIT 1),'IN') AS country
  FROM "WorkspaceItem" w JOIN "User" u ON u.id=w."ownerId" AND u."tenantId"=w."tenantId" AND u.status='ACTIVE'
  LEFT JOIN "MaterialProduct" p ON p.id=w.id AND p."tenantId"=w."tenantId"
  LEFT JOIN "MasterItem" c ON c.id=p."categoryId" AND c."tenantId"=w."tenantId"
  LEFT JOIN "MasterItem" un ON un.id=p."unitId" AND un."tenantId"=w."tenantId"
  LEFT JOIN "DomainProfile" d ON d."userId"=u.id AND d.role='VENDOR'
  LEFT JOIN "VendorProfile" v ON v."profileId"=d.id
  WHERE w."tenantId"=${tenantId} AND u.role='VENDOR' AND NOT EXISTS(SELECT 1 FROM "DomainProfile" blocked WHERE blocked."userId"=u.id AND blocked.role='VENDOR' AND blocked.verification='SUSPENDED')
    AND w.collection='MATERIAL_PRODUCTS' AND w.status IN ('PUBLISHED','OUT_OF_STOCK') AND w."publicAt" IS NOT NULL
)`;

function specificationValues(id:string){
  const value=Prisma.sql`b.specifications->${id}`;
  return Prisma.sql`SELECT value FROM jsonb_array_elements_text(CASE jsonb_typeof(${value}) WHEN 'array' THEN ${value}
    WHEN 'object' THEN jsonb_build_array(concat(${value}->>'min',' – ',${value}->>'max'))
    ELSE jsonb_build_array(${value}) END) v(value) WHERE length(value) BETWEEN 1 AND 160`;
}
async function normaliseMaterialCategories(tenantId:string,input:MaterialSearch){
  if(!input.category&&!input.mCategory.length&&!input.materialGroup&&!input.mUnit.length)return input;
  const rows=await catalogueRows(tenantId,["MATERIAL_CATEGORY"],{includeInactive:true});
  const code=(value:string)=>{const direct=rows.find(row=>row.id===value||row.code.toLowerCase()===value.toLowerCase()||row.name.toLowerCase()===value.toLowerCase());if(direct)return direct.code;const matches=rows.filter(row=>row.active&&catalogueMatches(row,value));return matches.length===1?matches[0]!.code:value;};
  const units=input.mUnit.length?await catalogueRows(tenantId,["MATERIAL_UNIT"],{includeInactive:true}):[];
  const unit=(value:string)=>{const direct=units.find(row=>row.id===value||row.code.toLowerCase()===value.toLowerCase()||row.name.toLowerCase()===value.toLowerCase());return direct?.code??value;};
  return {...input,category:input.category?code(input.category):undefined,mCategory:input.mCategory.map(code),mUnit:input.mUnit.map(unit),
    groupCategoryCodes:input.materialGroup?rows.filter(row=>row.materialGroup===input.materialGroup).map(row=>row.code):undefined};
}
function scope(input:MaterialSearch,omit=""):Prisma.Sql {
  if(!input.place.length)input={...input,place:defaultDiscoveryPlaces(input)};
  const clauses:Prisma.Sql[]=[Prisma.sql`true`];
  if(input.materialGroup)clauses.push(input.groupCategoryCodes?.length?Prisma.sql`b.category IN (${Prisma.join(input.groupCategoryCodes)})`:Prisma.sql`false`);
  const selected={...input,mCategory:[...input.mCategory,...input.category?[input.category]:[]],mBrand:[...input.mBrand,...input.brand?[input.brand]:[]],mAvailability:[...input.mAvailability,...input.availability?[input.availability]:[]]};
  for(const [field,column] of Object.entries(scalarFields)){
    const values=selected[field as keyof typeof scalarFields];
    if(field!==omit&&values.length)clauses.push(Prisma.sql`lower(b.${Prisma.raw('"'+column+'"')}) IN (${Prisma.join(values.map(v=>v.toLowerCase()))})`);
  }
  if(omit!=="mCity"&&input.mCity.length)clauses.push(Prisma.sql`EXISTS(SELECT 1 FROM unnest(b.cities) city WHERE lower(city) IN (${Prisma.join(input.mCity.map(v=>v.toLowerCase()))}))`);
  const location=input.location||input.city;
  if(location)clauses.push(Prisma.sql`EXISTS(SELECT 1 FROM unnest(b.cities) city WHERE strpos(lower(city),lower(${location}))>0)`);
  if(input.country)clauses.push(Prisma.sql`b.country=${input.country}`);
  if(input.place.length)clauses.push(Prisma.sql`(${Prisma.join(input.place.map(place=>Prisma.sql`(${place.country?Prisma.sql`b.country=${place.country} AND`:Prisma.empty} ${place.kind==="state"
    ?Prisma.sql`EXISTS(SELECT 1 FROM unnest(b.states) region WHERE lower(region)=lower(${place.value}))`
    :place.kind==="city"?Prisma.sql`(EXISTS(SELECT 1 FROM unnest(b.cities) city WHERE lower(city) IN (${Prisma.join(discoveryPlaceNames(place).map(name=>name.toLowerCase()))})) ${place.context?Prisma.sql`AND (cardinality(b.states)=0 OR EXISTS(SELECT 1 FROM unnest(b.states) region WHERE lower(region)=lower(${place.context})))`:Prisma.empty})`
    :Prisma.sql`(lower(b.locality)=lower(${place.value}) OR EXISTS(SELECT 1 FROM unnest(b.cities) city WHERE lower(city)=lower(${place.context||place.value})))`})`)," OR ")})`);
  if(input.subcategoryId)clauses.push(Prisma.sql`b."subcategoryId"=${input.subcategoryId}`);
  if(input.advertiser)clauses.push(Prisma.sql`b."ownerId"=${input.advertiser}`);
  if(input.q)clauses.push(Prisma.sql`strpos(lower(concat_ws(' ',b.title,b.description,b.brand,b.supplier,b."categoryLabel",b.data->>'model',b.data->>'variant',b.data->>'summary',b.data->>'specification',b.specifications::text,array_to_string(b.cities,' '))),lower(${input.q}))>0`);
  for(const flag of ["featured","verifiedSeller","hasPhotos"] as const)if(input[flag]&&omit!==flag)clauses.push(Prisma.sql`b.${Prisma.raw('"'+(flag==="verifiedSeller"?"verified":flag)+'"')}=true`);
  if(omit!=="price"){
    if(input.currency&&(input.minPrice!==undefined||input.maxPrice!==undefined||input.sort.startsWith("price-")))clauses.push(Prisma.sql`b.currency=${input.currency}`);
    if(input.minPrice!==undefined)clauses.push(Prisma.sql`b.pricing<>'ON_REQUEST' AND b."minPrice" IS NOT NULL AND (b.pricing='STARTING_FROM' OR (CASE WHEN b.pricing='RANGE' THEN COALESCE(b."maxPrice",b."minPrice") ELSE b."minPrice" END)>=${input.minPrice})`);
    if(input.maxPrice!==undefined)clauses.push(Prisma.sql`b.pricing<>'ON_REQUEST' AND b."minPrice"<=${input.maxPrice}`);
  }
  if(omit!=="quantity"){
    if(input.minOrder!==undefined)clauses.push(Prisma.sql`b.quantity>=${input.minOrder}`);
    if(input.maxOrder!==undefined)clauses.push(Prisma.sql`b.quantity<=${input.maxOrder}`);
  }
  if(omit!=="mQuantity"&&input.mQuantity.length)clauses.push(Prisma.sql`b.quantity IN (${Prisma.join(input.mQuantity.map(Number))})`);
  const specs=new Map<string,string[]>();for(const spec of input.mSpec)specs.set(spec.id,[...(specs.get(spec.id)||[]),spec.value]);
  for(const [id,values] of specs)if(omit!=="spec:"+id)clauses.push(Prisma.sql`EXISTS(SELECT 1 FROM (${specificationValues(id)}) s WHERE s.value IN (${Prisma.join(values)}))`);
  return Prisma.sql`(${Prisma.join(clauses," AND ")})`;
}
const labelFor=(field:string,value:string,label:string)=>field==="mAvailability"?stockLabels[value]||value:field==="mPricing"?pricingLabels[value]||value:field==="mDelivery"?(value==="1"?"Delivery available":"Delivery unavailable"):field==="mTax"?(value==="1"?"Tax included":"Tax added separately"):field.startsWith("spec:")&&["true","false"].includes(value)?value==="true"?"Yes":"No":label;

export async function materialFacetOptions(tenantId:string,input:MaterialSearch,request:z.infer<typeof materialFacetRequest>){
  input=await normaliseMaterialCategories(tenantId,input);
  const {field,search,cursor,limit}=request;
  // Keep other categories selectable while category-specific filters are active.
  const facetInput=field==="mCategory"?{...input,mBrand:[],brand:undefined,mUnit:[],mPricing:[],mSupplier:[],mSpec:[],minPrice:undefined,maxPrice:undefined,currency:undefined}:input;
  if(field==="mQuantity"){
    const rows=await db.$queryRaw<{value:number;count:number}[]>(Prisma.sql`${base(tenantId)} SELECT b.quantity::double precision AS value,count(DISTINCT b.id)::int AS count
      FROM b WHERE ${scope(input,field)} AND b.quantity>0 AND strpos(b.quantity::text,${search})>0 GROUP BY b.quantity ORDER BY b.quantity LIMIT ${limit+1} OFFSET ${cursor}`);
    const selected=input.mQuantity.length?await db.$queryRaw<{value:number;count:number}[]>(Prisma.sql`${base(tenantId)} SELECT b.quantity::double precision AS value,count(DISTINCT b.id) FILTER(WHERE ${scope(input,field)})::int AS count
      FROM b WHERE b.quantity IN (${Prisma.join(input.mQuantity.map(Number))}) GROUP BY b.quantity ORDER BY b.quantity`):[];
    const present=(row:{value:number;count:number})=>({value:String(row.value),label:new Intl.NumberFormat("en-IN",{maximumFractionDigits:6}).format(row.value),count:row.count});
    return {items:rows.slice(0,limit).map(present),selected:selected.map(present),next:rows.length>limit?cursor+limit:null};
  }
  if(!(field in scalarFields)&&field!=="mCity"&&!field.startsWith("spec:"))throw new Error("Unknown material facet.");
  const spec=field.startsWith("spec:")?field.slice(5):null;
  const definition=spec?await db.productSpecificationDefinition.findFirst({where:{id:spec,tenantId,active:true},select:{id:true,unit:true}}):null;
  if(spec&&!definition)return {items:[],next:null};
  const column=field in scalarFields?Prisma.raw('b."'+scalarFields[field as keyof typeof scalarFields]+'"'):Prisma.sql`x.value`;
  const title=field==="mCategory"?Prisma.sql`b."categoryLabel"`:field==="mUnit"?Prisma.sql`b."unitLabel"`:field==="mSupplier"?Prisma.sql`b.supplier`:column;
  const source=field==="mCity"?Prisma.sql`CROSS JOIN LATERAL unnest(b.cities) x(value)`:spec?Prisma.sql`CROSS JOIN LATERAL (${specificationValues(spec)}) x`:Prisma.empty;
  const rows=await db.$queryRaw<{value:string;label:string;count:number}[]>(Prisma.sql`${base(tenantId)}
    SELECT min(${column}) AS value,min(${title}) AS label,count(DISTINCT b.id)::int AS count FROM b ${source}
    WHERE ${scope(facetInput,field)} AND length(${column}) BETWEEN 1 AND 160 AND strpos(lower(${title}),lower(${search}))>0
    GROUP BY lower(${column}) ORDER BY lower(min(${title})),min(${column}) LIMIT ${limit+1} OFFSET ${cursor}`);
  const selectedValues=spec?input.mSpec.filter(s=>s.id===spec).map(s=>s.value):field in scalarFields||field==="mCity"?input[field as keyof Pick<MaterialSearch,"mCategory"|"mBrand"|"mUnit"|"mAvailability"|"mPricing"|"mCity"|"mSupplier"|"mDelivery"|"mTax">]:[];
  const selected=selectedValues.length?await db.$queryRaw<{value:string;label:string;count:number}[]>(Prisma.sql`${base(tenantId)}
    SELECT min(${column}) AS value,min(${title}) AS label,count(DISTINCT b.id) FILTER(WHERE ${scope(facetInput,field)})::int AS count FROM b ${source}
    WHERE lower(${column}) IN (${Prisma.join(selectedValues.map(v=>v.toLowerCase()))}) GROUP BY lower(${column}) ORDER BY min(${title})`):[];
  const present=(row:{value:string;label:string;count:number})=>({...row,label:[labelFor(field,row.value,row.label),definition?.unit].filter(Boolean).join(" ")});
  return {items:rows.slice(0,limit).map(present),selected:selected.map(present),next:rows.length>limit?cursor+limit:null};
}

export async function materialFilterFacets(tenantId:string,input:MaterialSearch){
  input=await normaliseMaterialCategories(tenantId,input);
  const groups=await Promise.all(Object.keys(labels).map(async key=>({key,label:labels[key]!,...await materialFacetOptions(tenantId,input,{field:key,search:"",cursor:0,limit:20})})));
  const categories=[...input.mCategory,...input.category?[input.category]:[]];
  const definitions=categories.length?await db.$queryRaw<{id:string;name:string;unit:string|null}[]>(Prisma.sql`${base(tenantId)} SELECT d.id,d.name,d.unit FROM "ProductSpecificationDefinition" d
    JOIN "MasterItem" category ON category.id=d."categoryId" AND category."tenantId"=d."tenantId"
    WHERE d."tenantId"=${tenantId} AND d.active AND lower(category.code) IN (${Prisma.join(categories.map(value=>value.toLowerCase()))})
    AND EXISTS(SELECT 1 FROM b WHERE ${scope({...input,mSpec:[]})} AND b.category=category.code AND b.specifications ? d.id)
    ORDER BY d."sortOrder",d.name,d.id LIMIT 16`):[];
  // Selected definitions remain removable even when another filter produces no matches.
  const missing=input.mSpec.map(s=>s.id).filter(id=>!definitions.some(d=>d.id===id));
  if(missing.length&&categories.length)definitions.push(...await db.productSpecificationDefinition.findMany({where:{tenantId,id:{in:missing},active:true,category:{OR:categories.map(code=>({code:{equals:code,mode:"insensitive" as const}}))}},select:{id:true,name:true,unit:true}}));
  const specs=await Promise.all(definitions.map(async d=>({key:"spec:"+d.id,label:d.name,unit:d.unit,...await materialFacetOptions(tenantId,input,{field:"spec:"+d.id,search:"",cursor:0,limit:20})})));
  const [stats]=await db.$queryRaw<{total:number;featured:number;verifiedSeller:number;hasPhotos:number;deliveryAvailable:number;minPrice:number|null;maxPrice:number|null;minOrder:number|null;maxOrder:number|null}[]>(Prisma.sql`${base(tenantId)}
    SELECT count(*) FILTER(WHERE ${scope(input)})::int AS total,
      count(*) FILTER(WHERE b.featured AND ${scope(input,"featured")})::int AS featured,
      count(*) FILTER(WHERE b.verified AND ${scope(input,"verifiedSeller")})::int AS "verifiedSeller",
      count(*) FILTER(WHERE b."hasPhotos" AND ${scope(input,"hasPhotos")})::int AS "hasPhotos",
      count(*) FILTER(WHERE b.delivery='1' AND ${scope(input,"mDelivery")})::int AS "deliveryAvailable",
      min(b."minPrice") FILTER(WHERE b.currency=${input.priceCurrency} AND b.pricing<>'ON_REQUEST' AND ${scope(input,"price")})::double precision AS "minPrice",
      max(COALESCE(b."maxPrice",b."minPrice")) FILTER(WHERE b.currency=${input.priceCurrency} AND b.pricing<>'ON_REQUEST' AND ${scope(input,"price")})::double precision AS "maxPrice",
      min(b.quantity) FILTER(WHERE ${scope(input,"quantity")})::double precision AS "minOrder",max(b.quantity) FILTER(WHERE ${scope(input,"quantity")})::double precision AS "maxOrder" FROM b`);
  return {groups:[...groups,...specs].filter(group=>group.items.length),stats:{...stats,currency:input.priceCurrency}};
}

export async function searchMaterialDirectory(tenantId:string,input:MaterialSearch){
  input=await normaliseMaterialCategories(tenantId,input);
  const preferred=!hasDiscoverySearch(input)?[...new Set([input.nearCity,input.nearCounty].filter((name):name is string=>Boolean(name)).flatMap(name=>discoveryCityNames(name,input.nearCountry,input.nearState)))]:[];
  const localOrder=preferred.length?Prisma.sql`CASE WHEN EXISTS(SELECT 1 FROM unnest(b.cities) city WHERE lower(city) IN (${Prisma.join(preferred.map(name=>name.toLowerCase()))})) ${input.nearCountry?Prisma.sql`AND b.country=${input.nearCountry}`:Prisma.empty} ${input.nearState?Prisma.sql`AND (cardinality(b.states)=0 OR EXISTS(SELECT 1 FROM unnest(b.states) region WHERE lower(region)=lower(${input.nearState})))`:Prisma.empty} THEN 0 ELSE 1 END`:Prisma.sql`(0+0)`;
  const order=input.sort==="price-low"?Prisma.sql`CASE WHEN b.pricing<>'ON_REQUEST' THEN b."minPrice" END ASC NULLS LAST`:input.sort==="price-high"?Prisma.sql`CASE WHEN b.pricing<>'ON_REQUEST' THEN b."minPrice" END DESC NULLS LAST`:input.sort==="newest"?Prisma.sql`b."publicAt" DESC`:
    Prisma.sql`${localOrder},b.featured DESC`;
  const [rows,total]=await db.$transaction([
    db.$queryRaw<{id:string;title:string;description:string|null;status:string;data:Prisma.JsonObject;ownerId:string;featured:boolean;verified:boolean;category:string|null;categoryLabel:string|null;unit:string|null;unitLabel:string|null}[]>(Prisma.sql`${base(tenantId)} SELECT b.* FROM b WHERE ${scope(input)} ORDER BY ${order},b."publicAt" DESC,b.id DESC LIMIT 20 OFFSET ${(input.page-1)*20}`),
    db.$queryRaw<{count:number}[]>(Prisma.sql`${base(tenantId)} SELECT count(*)::int AS count FROM b WHERE ${scope(input)}`),
  ],{isolationLevel:"RepeatableRead"});
  const keys=collectionConfigs.materialProducts.publicDataKeys||[];
  return {items:rows.map(row=>({id:row.id,title:row.title,description:row.description,status:row.status,featured:row.featured,
    data:{...Object.fromEntries(keys.filter(key=>Object.hasOwn(row.data,key)).map(key=>[key,row.data[key]])),category:row.category,categoryLabel:row.categoryLabel,unit:row.unit,unitLabel:row.unitLabel,
      featured:row.featured,verified:row.verified,advertiserId:row.ownerId}})),related:[],total:total[0]?.count||0,page:input.page,pageSize:20};
}
