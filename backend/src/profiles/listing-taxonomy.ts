import type {MasterKind} from "@the-property-pillar/contracts";
import {catalogueSelection} from "./catalogue.js";
import {ApiError} from "../utils/api-error.js";

const fields:Record<string,Record<string,MasterKind>>={properties:{propertyCategory:"PROPERTY_CATEGORY",propertyType:"PROPERTY_TYPE"},materialProducts:{category:"MATERIAL_CATEGORY",subcategoryId:"MATERIAL_SUBCATEGORY"},serviceProfiles:{serviceType:"PROFESSIONAL_CATEGORY"},workerProfiles:{trade:"TRADE"},jobs:{category:"JOB_CATEGORY"}};
/** Canonical immutable codes for new writes; unchanged historical values remain editable. */
export async function normaliseListingTaxonomy(tenantId:string,collection:string,data:Record<string,unknown>,previous?:Record<string,unknown>){
 for(const [field,kind] of Object.entries(fields[collection]??{})){
  const value=data[field];if(typeof value!=="string"||!value.trim()||field==="propertyType"&&value.toUpperCase()==="OTHER")continue;
  const unchanged=previous?.[field]===value&&previous.countryCode===data.countryCode;
  if((collection==="materialProducts"||collection==="jobs")&&unchanged)continue;
  const purpose=collection==="properties"?String(data.listingIntent||""):collection==="materialProducts"?"SUPPLY":collection==="jobs"?"EMPLOYMENT":"HIRE";
  const entry=await catalogueSelection(tenantId,kind,value,{exact:collection==="materialProducts",includeInactive:unchanged,country:typeof data.countryCode==="string"?data.countryCode:undefined,purpose:purpose||undefined});
  if(!entry){if(unchanged)continue;throw new ApiError(422,"INVALID_CATEGORY","Choose an active category available for this location and purpose.",{[field]:["Choose an active catalogue option."]});}
  if(kind==="PROPERTY_TYPE"&&data.propertyCategory){const parent=await catalogueSelection(tenantId,"PROPERTY_CATEGORY",String(data.propertyCategory),{includeInactive:unchanged});if(entry.parentId!==parent?.id)throw new ApiError(422,"INVALID_CATEGORY_PARENT","Choose a type belonging to this category.",{[field]:["Choose a matching property type."]});}
  if(kind==="MATERIAL_SUBCATEGORY"){
   const parent=await catalogueSelection(tenantId,"MATERIAL_CATEGORY",String(data.category||""),{includeInactive:unchanged});
   if(entry.parentId!==parent?.id)throw new ApiError(422,"INVALID_CATEGORY_PARENT","Choose a subcategory belonging to this category.",{[field]:["Choose a matching material subcategory."]});
  }
  data[field]=kind==="MATERIAL_SUBCATEGORY"?entry.id:entry.code;
 }
}
