"use client";

import {useMemo,useSyncExternalStore} from 'react';
import {listingNavigationEvent,pushListingUrl,replaceListingUrl} from '@/lib/listing-navigation';

function subscribe(listener:()=>void){
  window.addEventListener('popstate',listener);
  window.addEventListener(listingNavigationEvent,listener);
  return()=>{window.removeEventListener('popstate',listener);window.removeEventListener(listingNavigationEvent,listener);};
}
/** URL-backed controls also recover when an RSC route is reused on Back. */
export function useListingSearch(){
  const search=useSyncExternalStore(subscribe,()=>window.location.search,()=>'');
  return useMemo(()=>new URLSearchParams(search),[search]);
}
export function updateListingSearch(values:Record<string,string>,push=false){
  const next=new URL(window.location.href);
  for(const [key,value] of Object.entries(values))if(value)next.searchParams.set(key,value);else next.searchParams.delete(key);
  if(next.href!==window.location.href)(push?pushListingUrl:replaceListingUrl)(next);
}
export function listingPage(value:string|null){const page=Number(value);return Number.isSafeInteger(page)&&page>0?Math.min(page,10_000):1;}
