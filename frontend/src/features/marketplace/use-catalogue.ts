"use client";
import {useState} from "react";
import {useLocale} from "next-intl";
import {catalogueKinds,type CatalogueKind,type CatalogueModule,type CatalogueEntry} from "@the-property-pillar/contracts";
import {apiRequest} from "@/lib/api/client";
import {useListingQuery} from "./use-listing-query";
import {collectCursorPages} from "@/lib/cursor-pages";
export function useCatalogue(moduleOrKind:CatalogueModule|CatalogueKind,{country,purpose,parentId,enabled=true}:{country?:string;purpose?:string;parentId?:string;enabled?:boolean}={}){
 const [attempt,setAttempt]=useState(0);
 const locale=useLocale(),params=new URLSearchParams({locale,limit:"250"});
 params.set(catalogueKinds.some(kind=>kind===moduleOrKind)?"kind":"module",moduleOrKind);
 if(country)params.set("country",country);if(purpose)params.set("purpose",purpose);if(parentId)params.set("parentId",parentId);
 const path="/public/catalogue?"+params;
 const result=useListingQuery<{items:CatalogueEntry[];next:string|null}>(enabled?path:null,{retry:attempt,load:async()=>{
  const items=await collectCursorPages<CatalogueEntry>(cursor=>apiRequest(path+(cursor?"&cursor="+encodeURIComponent(cursor):"")));
  return {items,next:null};
 }});
 return {...result,items:result.data?.items,retry:()=>setAttempt(value=>value+1)};
}
