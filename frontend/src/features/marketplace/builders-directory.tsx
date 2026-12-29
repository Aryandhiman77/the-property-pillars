"use client";
import {useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {localePrefix,businessSpecialisationLabels} from "@the-property-pillar/contracts";
import {Search} from "lucide-react";
import {FeaturedDealerCard} from "@/features/home/featured-dealer-card";
import type {FeaturedCard} from "@/features/home/featured-profile-types";
import {useSiteLocation} from "@/features/location/site-location";
import {discoveryLocationParams,readSearchLocation} from "@/features/location/discovery-location";
import {CityDiscoveryControl} from "@/features/location/city-discovery-control";
import {LocationTitle} from "@/features/location/location-title";
import {MarketSearch} from "@/features/home/market-search";
import design from "./listing-results.module.css";
import {useListingQuery} from "./use-listing-query";
import {FilterContainer} from "./filter-container";
import {ListingGridSkeleton} from "./listing-grid-skeleton";
import {ListingViewToggle} from "./listing-view-toggle";
import {useMobileListView} from "./use-mobile-list-view";
import {imageSource} from "@/lib/image-source";
import styles from "./builders-directory.module.css";
type Builder=FeaturedCard&{id:string;featured:boolean;coverUrl?:string;coverFallbackUrl?:string;count:number;specializations?:string[]};
type Result={items:Builder[];total:number;page:number;pageSize:number;specializations?:Record<string,number>};
export function BuildersDirectory({locale}:{locale:string}){
 const route=useSearchParams(),{place}=useSiteLocation();
 const [query,setQuery]=useState(route.get("q")??""),[term,setTerm]=useState(query),[page,setPage]=useState(Math.max(1,Number(route.get("page"))||1)),[featured,setFeatured]=useState(route.get("featured")==="1"),[verified,setVerified]=useState(route.get("verified")==="1"),[grid,setGrid]=useState(route.get("view")!=="list"),[specializations,setSpecializations]=useState(businessSpecialisationLabels("BUILDER",route.getAll("specialization")));
 useMobileListView(setGrid);
 const routeKey=route.toString();
 useEffect(()=>{const params=new URLSearchParams(routeKey);setQuery(params.get("q")||"");setTerm(params.get("q")||"");setPage(Math.max(1,Number(params.get("page"))||1));setFeatured(params.get("featured")==="1");setVerified(params.get("verified")==="1");setSpecializations(businessSpecialisationLabels("BUILDER",params.getAll("specialization")));},[routeKey]);
 useEffect(()=>{const url=new URL(window.location.href);for(const [key,value]of Object.entries({q:query,page:page>1?String(page):"",featured:featured?"1":"",verified:verified?"1":"",view:grid?"grid":"list"})){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}url.searchParams.delete("specialization");specializations.forEach(value=>url.searchParams.append("specialization",value));if(url.href!==window.location.href)window.history.replaceState(window.history.state,"",url);},[query,page,featured,verified,grid,specializations]);
 useEffect(()=>{const timer=setTimeout(()=>setTerm(query.trim()),250);return()=>clearTimeout(timer);},[query]);
 useEffect(()=>{const search=(event:Event)=>{setQuery(String((event as CustomEvent).detail??""));setPage(1);};window.addEventListener("tpp:listing-search",search);return()=>window.removeEventListener("tpp:listing-search",search);},[]);
 useEffect(()=>{window.dispatchEvent(new CustomEvent("tpp:listing-search-state",{detail:query}));},[query]);
 const selectedLocation=readSearchLocation(new URLSearchParams(routeKey))||place;
 const params=term&&!readSearchLocation(new URLSearchParams(routeKey))?new URLSearchParams():discoveryLocationParams(selectedLocation);
 for(const [key,value]of route)if(["place","country"].includes(key))params.append(key,value);
 if(term)params.set("q",term);if(featured)params.set("featured","1");if(verified)params.set("verified","1");params.set("page",String(page));
 specializations.forEach(value=>params.append("specialization",value));
 const result=useListingQuery<Result>("/public/builders/search?"+params,{waitForLocation:!term&&!route.has("place")&&!route.has("country")});
 return <section className={styles.page}>
  <header className={design.heading}><div><h1><LocationTitle title="Builders"/></h1><p>Explore builder profiles and connect with developers.</p></div><MarketSearch locale={locale} compact simple/></header>
  <div data-listing-controls className="mobile-listing-controls"><div className="mobile-listing-search-row"><label><Search size={18}/><input type="search" placeholder="Search builders or location" aria-label="Search builders" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label><button type="button" onClick={()=>window.dispatchEvent(new Event("tpp:open-listing-filters"))}>Filters</button></div></div>
  <div className={styles.layout}><aside><FilterContainer count={Number(featured)+Number(verified)+specializations.length} reset={()=>{setFeatured(false);setVerified(false);setSpecializations([]);setPage(1);}}><CityDiscoveryControl/><label><input type="checkbox" checked={featured} onChange={event=>{setFeatured(event.target.checked);setPage(1);}}/>Featured builders</label><label><input type="checkbox" checked={verified} onChange={event=>{setVerified(event.target.checked);setPage(1);}}/>Verified builders</label>
    {(specializations.length>0||Object.keys(result.data?.specializations??{}).length>0)&&<fieldset className={styles.specializations}><legend>Project specializations</legend>{[...new Set([...specializations,...Object.keys(result.data?.specializations??{})])].map(value=><label key={value}><input type="checkbox" checked={specializations.includes(value)} onChange={()=>{setSpecializations(current=>current.includes(value)?current.filter(item=>item!==value):[...current,value]);setPage(1);}}/>{value}<small>{result.data?.specializations?.[value]??0}</small></label>)}</fieldset>}
   </FilterContainer></aside>
   <div><div data-listing-toolbar className={styles.toolbar}><strong role="status">{result.data?`${result.data.total} builders`:"Loading builders"}</strong><div><ListingViewToggle grid={grid} onChange={setGrid}/></div></div>
    {result.data?.total===0&&<CityDiscoveryControl expand/>}
    {result.error?<p role="alert">Could not load builders. Please refresh and try again.</p>:!result.data?<ListingGridSkeleton kind="dealers" row={!grid}/>:!result.data.items.length?<p>No builders match your search.</p>:<div className={grid?styles.grid:styles.list}>{result.data.items.map(builder=>{const href=`${localePrefix(locale)}/advertisers/${encodeURIComponent(builder.id)}`;return <FeaturedDealerCard key={builder.id} locale={locale} variant="builder" featured={builder.featured} directory row={!grid} card={{...builder,cover:imageSource(builder.coverUrl??builder.cover),logo:imageSource(builder.logo),coverFallback:imageSource(builder.coverFallbackUrl),propertyCount:builder.propertyCount??builder.count,href,contactHref:href+"#property-actions"}}/>;})}</div>}
    {result.data&&result.data.total>result.data.pageSize&&<nav className={styles.pagination} aria-label="Builder pages"><button disabled={page===1} onClick={()=>setPage(value=>value-1)}>Previous</button><span>Page {page}</span><button disabled={page*result.data.pageSize>=result.data.total} onClick={()=>setPage(value=>value+1)}>Next</button></nav>}
   </div>
  </div>
 </section>;
}
