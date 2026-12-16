"use client";
import Link from "next/link";
import {ArrowUpRight} from "lucide-react";
import {localePrefix} from "@the-property-pillar/contracts";
import {useSiteLocation} from "@/features/location/site-location";
import {discoveryLocationParams,scopedLocationHref} from "@/features/location/discovery-location";
import {useListingQuery} from "@/features/marketplace/use-listing-query";
import {ListingCard,type Listing} from "@/features/marketplace/directory";
import {HomeRail} from "./home-rail";
import css from "./home-sections.module.css";

function LocalDirectory({locale,kind,title}:{locale:string;kind:"materials"|"professionals"|"jobs";title:string}) {
  const {place}=useSiteLocation();
  const params=discoveryLocationParams(place);params.set("limit","6");
  const {data}=useListingQuery<{items:Listing[]}>(`/public/${kind}/search?${params}`,{waitForLocation:true});
  if(!data?.items.length)return null;
  return <section className={`market-width ${css.section}`} aria-label={title}>
    <header className={css.heading}><div><h2>{title}</h2>{place?.city&&<p>{place.city}</p>}</div><Link href={scopedLocationHref(`${localePrefix(locale)}/${kind}`,place)}>View all <ArrowUpRight size={16}/></Link></header>
    <HomeRail label={title} stateKey={kind+params.toString()} className={css.localRail}>{data.items.map(item=><ListingCard key={item.id} item={item} kind={kind} locale={locale}/>)}</HomeRail>
  </section>;
}
export function LocalMarketplace({locale}:{locale:string}) {
  return <><LocalDirectory locale={locale} kind="professionals" title="Professionals near you"/><LocalDirectory locale={locale} kind="materials" title="Construction materials near you"/><LocalDirectory locale={locale} kind="jobs" title="Jobs near you"/></>;
}
