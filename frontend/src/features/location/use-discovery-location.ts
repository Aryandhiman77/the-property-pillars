"use client";
import {useMemo} from "react";
import {useSiteLocation,type Place} from "./site-location";
import {readSearchLocation} from "./discovery-location";
import {useListingSearch} from "@/features/marketplace/use-listing-search";
/** URL scope overrides the existing session preference only for discovery, never account addresses. */
export function useDiscoveryLocation(){
 const context=useSiteLocation(),query=useListingSearch().toString();
 const place=useMemo(()=>{
  const selected=readSearchLocation(new URLSearchParams(query));
  return selected?{...selected,city:selected.city||"",area:selected.area||"",state:selected.state||"",source:"MANUAL" as const}:context.place;
 },[query,context.place]);
 return {...context,place:place as (Place & {places?:string[]})|null};
}
