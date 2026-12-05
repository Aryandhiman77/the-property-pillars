"use client";

import {useEffect,useRef,useState} from "react";
import {usePathname} from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {ArrowUpRight,MapPin} from "lucide-react";
import {apiRequest} from "@/lib/api/client";
import {imageSource} from "@/lib/image-source";
import {TopBuilders} from "./home-discovery-sections";
import {HomeRail} from "./home-rail";
import styles from "./page-discovery.module.css";

type Project={id:string;slug:string;name:string;cityName?:string;localityName?:string;media?:{url:string}[]};
function ProjectRail({locale,upcoming}:{locale:string;upcoming:boolean}){
  const [projects,setProjects]=useState<Project[]>([]);
  useEffect(()=>{
    const abort=new AbortController();
    const stages=upcoming?["PRE_LAUNCH","NEW_LAUNCH"]:["UNDER_CONSTRUCTION"];
    void Promise.all(stages.map(status=>apiRequest<{items:Project[]}>("/public/new-projects?"+new URLSearchParams({status}),{signal:abort.signal}).then(page=>page.items||[],()=>[])))
      .then(groups=>{if(!abort.signal.aborted)setProjects([...new Map(groups.flat().map(project=>[project.id,project])).values()].slice(0,8));});
    return()=>abort.abort();
  },[upcoming]);
  if(!projects.length)return null;
  const title=upcoming?"Upcoming projects":"Ongoing projects";
  return <section className={styles.section} aria-label={title}>
    <header><h2>{title}</h2><Link href={`/${locale}/projects?status=${upcoming?"NEW_LAUNCH":"UNDER_CONSTRUCTION"}`}>View all <ArrowUpRight size={16}/></Link></header>
    <HomeRail label={title.toLowerCase()} className={styles.rail}>
      {projects.map(project=><Link className={styles.card} key={project.id} href={`/${locale}/projects/${encodeURIComponent(project.slug||project.id)}`}>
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
    {showBuilders&&path!==`/${locale}`&&path!==`/${locale}/`&&<TopBuilders locale={locale} featuredOnly/>}
    <div className="market-width"><ProjectRail locale={locale} upcoming/><ProjectRail locale={locale} upcoming={false}/></div>
  </>}</div>;
}
