"use client";
import {useEffect,type ReactNode} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {localePrefix} from "@the-property-pillar/contracts";
import {useSiteLocation} from "@/features/location/site-location";
import {scopedLocationHref} from "@/features/location/discovery-location";
import {MarketplaceNavigationSkeleton} from "@/features/marketplace/navigation-loading";
export function ProjectLocationScope({locale,children}:{locale:string;children:ReactNode}){
 const {place,status}=useSiteLocation(),router=useRouter(),route=useSearchParams(),query=route.toString();
 const explicit=["q","place","city","locality","country","builderId","builder","nearCity","nearCounty","locationMode"].some(key=>Boolean(route.get(key)));
 const stale=!explicit&&Boolean(place?.city)&&(route.get("nearCity")!==place?.city||route.get("nearCountry")!==(place?.countryCode||""));
 useEffect(()=>{if(!stale||!place)return;const params=new URLSearchParams(query);for(const key of ["nearCity","nearCounty","nearState","nearCountry"])params.delete(key);router.replace(scopedLocationHref(`${localePrefix(locale)}/projects?${params}`,place),{scroll:false});},[stale,place,query,router,locale]);
 return stale||(!explicit&&!route.get("nearCity")&&(status==="idle"||status==="loading"))?<MarketplaceNavigationSkeleton href={`${localePrefix(locale)}/projects?${query}`}/>:children;
}
