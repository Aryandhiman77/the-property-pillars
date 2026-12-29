import {apiRequest} from "@/lib/api/client";
import {acquireServiceLocation} from "@/features/skilled-services/gps";
import {siteGpsPolicy} from "./site-location-policy";
import type {LocationAddressDraft} from "./location-address";
import type {Place} from "./site-location";

/** Search-only pickup never commits the global preference or address-book candidate. */
export async function pickupSearchLocation(signal:AbortSignal):Promise<Place>{
 const coords=await acquireServiceLocation(siteGpsPolicy,signal);
 const controller=new AbortController(),cancel=()=>controller.abort();
 signal.addEventListener("abort",cancel,{once:true});
 const timeout=setTimeout(cancel,8000);
 try{
  const result=await apiRequest<Partial<LocationAddressDraft>>("/locations/reverse-address",{method:"POST",body:{latitude:coords.latitude,longitude:coords.longitude},signal:controller.signal});
  if(signal.aborted)throw new DOMException("Location pickup cancelled","AbortError");
  if(!result.city?.trim())throw new Error("Your city could not be found. Choose it from suggestions.");
  return {city:result.city.trim(),county:result.county,state:result.state??"",area:"",countryCode:result.countryCode,country:result.country,latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,source:"GPS",locationMode:"city",updatedAt:Date.now()};
 }finally{clearTimeout(timeout);signal.removeEventListener("abort",cancel);}
}
