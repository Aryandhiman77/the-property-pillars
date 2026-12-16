"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import {useEffect, useState} from "react";
import Link from "next/link";
import {ArrowUpLeft} from "lucide-react";
import {useTranslations} from "next-intl";
import {apiRequest} from "@/lib/api/client";
import styles from "./market-search.module.css";

type Hit = {id: string; title?: string; slug?: string; name?: string; cityName?: string; data?: {city?: string; locality?: string; projectOrSociety?: string}};

export function SearchPreview({locale, route, query,location,onCount,countOnly=false}: {locale: string; route: string; query: string;location?:string;countOnly?:boolean;onCount?:(value:{query:string;route:string;total:number|null})=>void}) {
  const t = useTranslations("Site");
  const projects = route === "projects";
  const path = projects ? `/public/new-projects?${query}` : `/public/${route}/search?${query}&limit=${countOnly?1:3}`;
  const [response, setResponse] = useState<{path: string; page: {total: number; items: Hit[]} | null}>();
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void apiRequest<{total: number; items: Hit[]}>(path, {signal: controller.signal})
        .then(page => {if (!controller.signal.aborted) setResponse({path, page});})
        .catch(() => {if (!controller.signal.aborted) setResponse({path, page: null});});
    }, 280);
    return () => {clearTimeout(timer); controller.abort();};
  }, [path]);
  const page = response?.path === path ? response.page : undefined;
  useEffect(()=>{onCount?.({query,route,total:page?.total??null});},[page,query,route,onCount]);
  if(countOnly)return null;
  return <section className={styles.preview} aria-busy={page === undefined}>
    <div className={styles.previewHeading}><strong role="status">{page === undefined ? t("searchingListings") : page === null ? t("resultsUnavailable") :
      locale==="en"?`${page.total} matching ${route==="properties"?"listings":"results"}`:t(route === "properties" ? "listingCount" : "results", {count: page.total})}</strong><span>{location}</span></div>
    {page && page.items.length > 0 && <ul>{page.items.slice(0, 3).map(item => <li key={item.id}>
      <Link href={`${localePrefix(locale)}/${route}/${encodeURIComponent(projects ? item.slug || item.id : item.id)}`}>
        <span>{item.title || item.name}<small>{[item.data?.projectOrSociety, item.data?.locality, item.data?.city || item.cityName].filter(Boolean).join(", ")}</small></span><ArrowUpLeft size={18} aria-hidden="true"/>
      </Link>
    </li>)}</ul>}
  </section>;
}
