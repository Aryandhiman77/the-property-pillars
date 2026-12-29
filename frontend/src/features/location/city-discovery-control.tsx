"use client";
import {usePathname,useRouter} from "next/navigation";
import {MapPin} from "lucide-react";
import {useLocale} from "next-intl";
import {cityDiscoveryLabels} from "@/i18n/city-discovery-labels";
import {useSiteLocation,type Place} from "./site-location";
import {changeDiscoveryLocation,readSearchLocation} from "./discovery-location";
import {useListingSearch} from "@/features/marketplace/use-listing-search";
import css from "./city-discovery-control.module.css";

/** Listing discovery stays URL-local; header preference remains independent. */
export function CityDiscoveryControl({delivery=false,expand=false}:{delivery?:boolean;expand?:boolean}){
 const {place}=useSiteLocation(),params=useListingSearch(),pathname=usePathname(),router=useRouter();
 const t=cityDiscoveryLabels(useLocale());
 const selected=readSearchLocation(params)||place,mode=selected?.locationMode||"city";
 function change(locationMode:"city"|"nearby"|"all"){
  const next:Place={...selected,area:"",city:selected?.city||"",state:selected?.state||"",source:"MANUAL",locationMode,updatedAt:Date.now()};
  delete (next as Place&{places?:string[]}).places;
  if(locationMode==="all"){next.city="";next.state="";next.countryCode=undefined;next.cityId=undefined;next.county=undefined;}
  const query=changeDiscoveryLocation(params,next);
  if(params.has("q"))query.set("q",params.get("q")!);
  router.push(pathname+(query.size?"?"+query:""),{scroll:false});
 }
 return <section className={css.control} aria-label={delivery?"Delivery city":"Search city"} data-city-discovery-control>
  {!expand&&<><strong>{delivery?t.delivery:t.city}</strong><button className={css.city} type="button" title={mode==="all"?t.all:selected?.city||selected?.state||t.select} onClick={event=>{event.currentTarget.closest("dialog")?.close();window.dispatchEvent(new CustomEvent("tpp:open-location-selector",{detail:{scope:"listing"}}));}}><MapPin size={15}/><span className={css.cityName}>{mode==="all"?t.all:selected?.city||selected?.state||t.select}</span><small>{t.change}</small></button></>}
  <div className={css.modes} role="group" aria-label="Search area">
   {!expand&&<button type="button" disabled={!selected?.city} aria-pressed={mode==="city"} onClick={()=>change("city")}>{t.inCity}</button>}
   <button type="button" disabled={!selected?.city} aria-pressed={mode==="nearby"} onClick={()=>change("nearby")}>{t.nearby}</button>
   <button type="button" aria-pressed={mode==="all"} onClick={()=>change("all")}>{t.all}</button>
  </div>
  {mode==="nearby"&&<small>{t.note}</small>}
 </section>;
}
