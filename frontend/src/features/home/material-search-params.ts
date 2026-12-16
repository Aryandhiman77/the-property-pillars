import {readPropertySearch} from "./property-search-params";
export const multiMaterialFilters=["mCategory","mBrand","mUnit","mAvailability","mPricing","mCity","mSupplier","mDelivery","mSpec","place"] as const;
export const materialSearchKeys=[...multiMaterialFilters,"minPrice","maxPrice","currency","featured","verifiedSeller","hasPhotos"] as const;
export function readMaterialSearch(query:Record<string,string|string[]|undefined>){
  const params=new URLSearchParams();
  for(const key of multiMaterialFilters){
    if(key==="place"){for(const entry of new URLSearchParams(readPropertySearch({place:query.place})).getAll("place"))params.append("place",entry);continue;}
    const values=query[key];
    for(const value of [...new Set(Array.isArray(values)?values.slice(0,60):values?[values]:[])]){
      if(typeof value!=="string"||!value.trim())continue;
      if(key==="mSpec"){
        try{const spec=JSON.parse(value);if(typeof spec.id==="string"&&spec.id.trim()&&spec.id.length<=160&&typeof spec.value==="string"&&spec.value.trim()&&spec.value.length<=160)params.append(key,JSON.stringify({id:spec.id.trim(),value:spec.value.trim()}));}catch{}
      }else if(value.length<=160)params.append(key,value.trim());
    }
  }
  for(const [old,key] of [["brand","mBrand"],["availability","mAvailability"]])if(typeof query[old]==="string"&&query[old].length<=160&&!params.has(key))params.append(key,query[old]);
  for(const key of ["minPrice","maxPrice"]){const value=query[key];if(typeof value==="string"&&value.trim()&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=1e15)params.set(key,String(Number(value)));}
  if(typeof query.currency==="string"&&/^[A-Z]{3}$/.test(query.currency))params.set("currency",query.currency);
  for(const key of ["featured","verifiedSeller","hasPhotos"])if(query[key]==="1")params.set(key,"1");
  return params.toString();
}
