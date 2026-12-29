"use client";
import {useCallback,useEffect,useRef,useSyncExternalStore} from 'react';
import {apiRequest} from '@/lib/api/client';
import {listingQueryCache,listingRequestKey,emptyListingQuerySnapshot,type ListingQuerySnapshot} from '@/lib/listing-query-cache';
import {useMarketplaceAuth} from '@/features/auth/marketplace-session';
import {useDiscoveryLocation as useSiteLocation} from '@/features/location/use-discovery-location';

// Separate cache entries between signed-in sessions without putting credentials in storage.
const sessions=new WeakMap<object,number>();let nextSession=0;
function scope(session:object|null|undefined){if(!session)return 'guest';let id=sessions.get(session);if(id===undefined){id=++nextSession;sessions.set(session,id);}return 'session-'+id;}
export function useListingQuery<T>(path:string|null,{load,maxAge=30_000,retry=0,waitForLocation=false}:{load?:()=>Promise<T>;maxAge?:number;retry?:number;waitForLocation?:boolean}={}){
  const location=useSiteLocation();
  const locationReady=!waitForLocation||Boolean(location.place)||!["idle","loading"].includes(location.status);
  const auth=useMarketplaceAuth(),enabled=Boolean(path)&&locationReady&&(auth?.state!=='loading'||Boolean(auth.session));
  const key=scope(auth?.session)+'|'+listingRequestKey(path??''),loader=useRef(load);loader.current=load;
  const subscribe=useCallback((listener:()=>void)=>enabled?listingQueryCache.subscribe(key,listener):()=>{},[enabled,key]);
  const snapshot=useCallback(()=>enabled?listingQueryCache.snapshot<T>(key):emptyListingQuerySnapshot as ListingQuerySnapshot<T>,[enabled,key]);
  const result=useSyncExternalStore(subscribe,snapshot,()=>emptyListingQuerySnapshot as ListingQuerySnapshot<T>);
  const refresh=useCallback((force=false)=>{if(enabled&&path){const currentLoad=loader.current;void listingQueryCache.fetch<T>(key,()=>currentLoad?currentLoad():apiRequest<T>(path),{maxAge,force}).catch(()=>{});}},[enabled,key,path,maxAge]);
  useEffect(()=>{refresh(retry>0);},[refresh,retry]);
  useEffect(()=>{const focus=()=>refresh();window.addEventListener('focus',focus);window.addEventListener('online',focus);return()=>{window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};},[refresh]);
  return result;
}
