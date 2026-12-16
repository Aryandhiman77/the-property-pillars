"use client";

import {localePrefix,localeHome} from "@the-property-pillar/contracts";
import {useEffect,useMemo,useRef,useState} from "react";
import {usePathname} from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {ArrowUpRight,MapPin} from "lucide-react";
import {useListingQuery} from "@/features/marketplace/use-listing-query";
import {imageSource} from "@/lib/image-source";
import {TopBuilders} from "./home-discovery-sections";
import {HomeRail} from "./home-rail";
import styles from "./page-discovery.module.css";

type Project={id:string;slug:string;name:string;cityName?:string;localityName?:string;media?:{url:string}[]};
function ProjectRail({locale,upcoming}:{locale:string;upcoming:boolean}){
  const first=useListingQuery<{items:Project[]}>('/public/new-projects?'+new URLSearchParams({status:upcoming?'PRE_LAUNCH':'UNDER_CONSTRUCTION'}));
  const second=useListingQuery<{items:Project[]}>(upcoming?'/public/new-projects?status=NEW_LAUNCH':null);
  const projects=useMemo(()=>[...new Map([...(first.data?.items??[]),...(upcoming?second.data?.items??[]:[])].map(project=>[project.id,project])).values()].slice(0,8),[first.data,second.data,upcoming]);
  if(!projects.length)return null;
  const title=upcoming?"Upcoming projects":"Ongoing projects";
  return <section className={styles.section} aria-label={title}>
    <header><h2>{title}</h2><Link href={`${localePrefix(locale)}/projects?status=${upcoming?"NEW_LAUNCH":"UNDER_CONSTRUCTION"}`}>View all <ArrowUpRight size={16}/></Link></header>
    <HomeRail label={title.toLowerCase()} className={styles.rail}>
      {projects.map(project=><Link className={styles.card} data-listing-id={project.id} key={project.id} href={`${localePrefix(locale)}/projects/${encodeURIComponent(project.slug||project.id)}`}>
        <Image src={imageSource(project.media?.[0]?.url)||"/images/daylight/banners/projects.webp"} width={420} height={220} alt={project.name} unoptimized/>
        <div><small>{upcoming?"Upcoming":"Under construction"}</small><h3>{project.name}</h3>{(project.cityName||project.localityName)&&<p><MapPin size={14}/>{[project.localityName,project.cityName].filter(Boolean).join(", ")}</p>}</div>
      </Link>)}
    </HomeRail>
  </section>;
}

export function PageDiscovery({locale}:{locale:string}){
  const path=usePathname(),host=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
  const [showBuilders,setShowBuilders]=useState(true);
  useEffect(()=>{
    setVisible(false);
    if(!host.current)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setShowBuilders(!document.querySelector("#featured-builders, #top-builders"));setVisible(true);observer.disconnect();}},{rootMargin:"600px"});
    observer.observe(host.current);return()=>observer.disconnect();
  },[path]);
  return <div ref={host} className={styles.discovery} data-page-discovery>{visible&&<>
    {showBuilders&&path!==localeHome(locale)&&path!==`${localePrefix(locale)}/`&&<TopBuilders locale={locale} featuredOnly/>}
    <div className="market-width"><ProjectRail locale={locale} upcoming/><ProjectRail locale={locale} upcoming={false}/></div>
  </>}</div>;
}
