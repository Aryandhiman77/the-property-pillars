"use client";
import {useSiteLocation} from "./site-location";
import {useListingSearch} from "@/features/marketplace/use-listing-search";
import {searchLocationName} from "./discovery-location";
import {useEffect,useState} from "react";
import {apiRequest} from "@/lib/api/client";
export function LocationTitle({title,query}:{title:string;query?:string}){
 const {place}=useSiteLocation(),route=useListingSearch(),params=query===undefined?route:new URLSearchParams(query),location=searchLocationName(params,place),term=params.get("q")||"",[match,setMatch]=useState<{term:string;name:string}|null>(null);
 useEffect(()=>{if(!term||location)return;const abort=new AbortController();void apiRequest<{kind:string;value:string}[]>("/public/properties/suggestions?"+new URLSearchParams({q:term}),{signal:abort.signal}).then(items=>{const exact=items.find(item=>["city","state","locality"].includes(item.kind)&&item.value.toLowerCase()===term.trim().toLowerCase());setMatch({term,name:exact?.value||""});}).catch(()=>{});return()=>abort.abort();},[term,location]);
 const name=location||(match?.term===term?match.name:"");return <>{title}{name?` in ${name}`:""}</>;
}
