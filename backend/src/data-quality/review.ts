import {parentKind,listingCurrencyCodes,isCalendarDate,type MasterKind} from "@the-property-pillar/contracts";
type Master={id:string;tenantId:string;kind:string;code:string;name:string;parentId:string|null;active:boolean};
type Listing={id:string;tenantId:string;collection:string;status:string;data:unknown};
type Product={id:string;tenantId:string;categoryId:string|null;subcategoryId:string|null;unitId:string|null;brand:string|null};
export type QualityIssue={kind:string;tenantId:string;recordIds:string[];labels:string[];reason:string;action:string};
export const qualityKey=(value:string)=>value.normalize("NFKD").replace(/\p{Mark}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
function distance(a:string,b:string){let previous=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const current=[i];for(let j=1;j<=b.length;j++)current[j]=Math.min(current[j-1]!+1,previous[j]!+1,previous[j-1]!+(a[i-1]===b[j-1]?0:1));previous=current;}return previous[b.length]!;}
/** Read-only evidence. Similar labels are review candidates, never merge instructions. */
export function reviewDataQuality(masters:Master[],listings:Listing[],products:Product[]){
  const issues:QualityIssue[]=[],byId=new Map(masters.map(row=>[row.id,row]));
  const add=(kind:string,tenantId:string,recordIds:string[],labels:string[],reason:string,action:string)=>issues.push({kind,tenantId,recordIds:[...new Set(recordIds)],labels:[...new Set(labels)],reason,action});
  const groups=new Map<string,Master[]>();
  for(const master of masters){
    const expected=parentKind[master.kind as MasterKind],parent=master.parentId?byId.get(master.parentId):undefined;
    if(expected?(!parent||parent.tenantId!==master.tenantId||parent.kind!==expected):Boolean(master.parentId))
      add("INVALID_MASTER_PARENT",master.tenantId,[master.id,...master.parentId?[master.parentId]:[]],[master.kind,master.name],"Missing, foreign-tenant or incompatible parent.","Review the source record and intended hierarchy. Do not assign an inferred parent.");
    const key=[master.tenantId,master.kind,qualityKey(master.name)].join("|");groups.set(key,[...groups.get(key)??[],master]);
  }
  for(const rows of groups.values())if(rows.length>1){
    const city=rows[0]!.kind==="CITY",distinctParents=new Set(rows.map(row=>row.parentId)).size>1;
    add(city?"AMBIGUOUS_CITY_NAME":"DUPLICATE_MASTER_LABEL",rows[0]!.tenantId,rows.map(row=>row.id),rows.map(row=>`${row.name} [${row.code}; parent ${row.parentId??"none"}; ${row.active?"active":"inactive"}]`),city&&distinctParents?"The same city name occurs in different regions; these may be legitimate places.":"Matching normalised labels do not prove that records are equivalent.",city?"Use country, region and stable city IDs to disambiguate; preserve legitimate cities.":"Check references, aliases and business identity before an approved reversible change.");
  }
  const spellingScopes=new Map<string,Master[]>();
  for(const row of masters.filter(row=>row.kind==="CITY"||row.kind.includes("CATEGORY"))){
    const key=[row.tenantId,row.kind,row.parentId??""].join("|");spellingScopes.set(key,[...spellingScopes.get(key)??[],row]);
  }
  for(const rows of spellingScopes.values())for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i]!,b=rows[j]!,left=qualityKey(a.name),right=qualityKey(b.name);
    const first=a.name.split(/\s+/),second=b.name.split(/\s+/);
    // Different explicit acronyms (e.g. OPC/PPC cement) identify product types,
    // not evidence of a spelling mistake. Do not put them in a merge review.
    if(first[0]!==second[0]&&/^[A-Z0-9]{2,5}$/.test(first[0]??"")&&/^[A-Z0-9]{2,5}$/.test(second[0]??"")&&first.slice(1).join(" ").toLowerCase()===second.slice(1).join(" ").toLowerCase())continue;
    if(left!==right&&Math.min(left.length,right.length)>=5&&Math.abs(left.length-right.length)<=1&&distance(left,right)===1)
      add(a.kind==="CITY"?"ALTERNATIVE_LOCATION_SPELLING":"CATEGORY_SPELLING_CANDIDATE",a.tenantId,[a.id,b.id],[a.name,b.name],"Labels under the same parent differ by one character; they may still identify distinct records.","Review aliases, location context or product-level evidence. Do not consolidate merely because labels are similar.");
  }
  const brands=[...masters.filter(row=>row.kind==="BRAND").map(row=>({tenantId:row.tenantId,id:row.id,label:row.name})),...products.filter(row=>row.brand?.trim()).map(row=>({tenantId:row.tenantId,id:row.id,label:row.brand!.trim()}))];
  for(const tenantId of new Set(brands.map(row=>row.tenantId))){
    const rows=brands.filter(row=>row.tenantId===tenantId),labels=[...new Set(rows.map(row=>row.label))].sort();
    for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
      const a=qualityKey(labels[i]!),b=qualityKey(labels[j]!);if(a!==b&&(Math.min(a.length,b.length)<5||Math.abs(a.length-b.length)>1||distance(a,b)>1))continue;
      const matches=rows.filter(row=>row.label===labels[i]||row.label===labels[j]);
      add("AMBIGUOUS_BRAND",tenantId,matches.map(row=>row.id),[labels[i]!,labels[j]!],"Case/spelling similarity only; manufacturer identity and product evidence are unconfirmed.","Compare packaging, manufacturer and supplier evidence. Do not merge or rewrite labels automatically.");
    }
  }
  const listingById=new Map(listings.map(row=>[row.id,row]));
  for(const product of products){
    for(const [field,kind] of [["categoryId","MATERIAL_CATEGORY"],["subcategoryId","MATERIAL_SUBCATEGORY"],["unitId","MATERIAL_UNIT"]] as const){
      const id=product[field],master=id?byId.get(id):undefined;
      if(id&&(!master||master.kind!==kind||master.tenantId!==product.tenantId)||field==="categoryId"&&!id)
        add("PRODUCT_CATALOGUE_LINK",product.tenantId,[product.id,...id?[id]:[]],[field,listingById.get(product.id)?.status??"unknown"],"Missing or incompatible catalogue relationship; an incomplete draft may be intentional.","Review product and saved supplier/category references before reclassification.");
    }
    if(product.subcategoryId&&byId.get(product.subcategoryId)?.parentId!==product.categoryId)
      add("PRODUCT_CATEGORY_PARENT_MISMATCH",product.tenantId,[product.id,product.subcategoryId,...product.categoryId?[product.categoryId]:[]],[],"The subcategory does not belong to the saved category.","Check original offer and supplier evidence. Do not automatically split or reassign products.");
    const listing=listingById.get(product.id),data=listing?.data as Record<string,unknown>|undefined;
    if(data&&typeof data.category==="string"&&product.categoryId){
      const exact=masters.filter(row=>row.tenantId===product.tenantId&&row.kind==="MATERIAL_CATEGORY"&&[row.id,row.code,row.name].includes(data.category as string));
      if(exact.length===1&&exact[0]!.id!==product.categoryId)add("PRODUCT_LEGACY_CATEGORY_MISMATCH",product.tenantId,[product.id,product.categoryId,exact[0]!.id],[data.category],"Legacy listing category and relational category identify different masters.","Review sources/import history. Preserve product URL, supplier and current relationships pending approval.");
    }
  }
  for(const listing of listings){
    if(!listing.data||typeof listing.data!=="object"||Array.isArray(listing.data))continue;
    const data=listing.data as Record<string,unknown>;
    const priced=["price","startingPrice","indicativePrice","salaryMin","salaryMax","dailyRate"].some(key=>typeof data[key]==="number");
    if(priced&&data.priceMode!=="ON_REQUEST"&&data.pricingType!=="ON_REQUEST"&&(typeof data.currency!=="string"||!listingCurrencyCodes.includes(data.currency)))
      add("MISSING_OR_INVALID_CURRENCY",listing.tenantId,[listing.id],[listing.collection,listing.status],"A numeric amount has no supported explicit currency; legacy defaults are not currency evidence.","Verify original currency. Do not convert or relabel amounts automatically.");
    for(const [min,max] of [["price","maxPrice"],["startingPrice","maximumPrice"],["indicativePrice","maxPrice"],["salaryMin","salaryMax"],["minArea","maxArea"]])
      if(typeof data[min!]==="number"&&typeof data[max!]==="number"&&Number(data[min!])>Number(data[max!]))add("INVERTED_RANGE",listing.tenantId,[listing.id],[min!,max!,listing.status],"The maximum is below the minimum.","Confirm bounds; do not swap saved values automatically.");
    for(const key of ["applicationDeadline","possessionDate","availableFrom","requiredByDate","validUntil"])
      if(data[key]!=null&&data[key]!==""&&!isCalendarDate(data[key]))add("INVALID_DATE",listing.tenantId,[listing.id],[key,listing.status],"A date-only field contains an invalid calendar date or incompatible format.","Review original evidence; do not guess a replacement date.");
  }
  return issues;
}
