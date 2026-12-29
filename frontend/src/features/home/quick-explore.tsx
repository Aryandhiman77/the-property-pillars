"use client";
import {usePathname, useRouter} from "next/navigation";
import {Suspense, useEffect, useId, useRef, type CSSProperties} from "react";
import {RailControls} from "@/components/ui/rail-controls";
import {HomeRail} from "./home-rail";
import Link from "next/link";
import {useMarketplaceNavigation} from "@/features/marketplace/navigation-loading";
import Image from "next/image";
import {marketplaceTabLabels} from "@/i18n/marketplace-tab-labels";
import type {AppLocale} from "@/i18n/config";
import {PropertyCategories,useHomePropertyCategories} from "./home-discovery-sections";
import {useDiscoveryLocation as useSiteLocation} from "@/features/location/use-discovery-location";
import {scopedLocationHref} from "@/features/location/discovery-location";
import { Building2, Construction, Wrench, BriefcaseBusiness, Users, Landmark, Search, BrickWall } from "lucide-react";
import {
  localePrefix,
  propertyCategoryCards,
} from "@the-property-pillar/contracts";
import styles from "./quick-explore.module.css";
type ShortcutProps={locale:string;selection?:string;onSelect?:(path:string)=>void;animate?:boolean;controls?:boolean};
export function MarketplaceShortcuts(props:ShortcutProps) { return <Suspense><ShortcutLinks {...props}/></Suspense>; }
function ShortcutLinks({ locale,selection,onSelect,animate=false,controls=false }: ShortcutProps) {
  const {place}=useSiteLocation();
  const prefix = localePrefix(locale);
  const tabLabels=marketplaceTabLabels(locale as AppLocale);
  const pathname=usePathname();
  const nav=useRef<HTMLElement>(null);
  const id=useId();
  const router=useRouter();
  const navigation=useMarketplaceNavigation();
  const pending=navigation.pending?.href??null;
  useEffect(()=>{
    const element=nav.current;
    if(!animate||!element)return;
    const desktop=matchMedia("(min-width:901px)");
    const reducedMotion=matchMedia("(prefers-reduced-motion:reduce)");
    const cards=Array.from(element.querySelectorAll<HTMLElement>("a,button"));
    let observer:IntersectionObserver|undefined;
    const update=()=>{
      observer?.disconnect();
      cards.forEach(card=>card.removeAttribute("data-reveal"));
      if(!desktop.matches||reducedMotion.matches||!("IntersectionObserver" in window))return;
      observer=new IntersectionObserver(entries=>{
        entries.forEach(entry=>{
          if(!entry.isIntersecting)return;
          (entry.target as HTMLElement).dataset.reveal="visible";
          observer?.unobserve(entry.target);
        });
      },{threshold:0.15});
      cards.forEach(card=>{card.dataset.reveal="pending";observer!.observe(card);});
    };
    update();
    desktop.addEventListener("change",update);
    reducedMotion.addEventListener("change",update);
    return()=>{
      observer?.disconnect();
      cards.forEach(card=>card.removeAttribute("data-reveal"));
      desktop.removeEventListener("change",update);
      reducedMotion.removeEventListener("change",update);
    };
  },[animate]);
  useEffect(()=>{const active=nav.current?.querySelector<HTMLElement>('[aria-current="page"]');if(active&&nav.current)nav.current.scrollTo({left:Math.max(0,active.offsetLeft-nav.current.clientWidth/2+active.clientWidth/2),behavior:pending||matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});},[pathname,pending]);
  const links = (
    <nav
      id={id} className={`${controls ? "" : "market-width"} ${styles.shortcuts}`}
      aria-label="Explore marketplace" ref={nav} data-market-shortcuts data-animated-shortcuts={animate||undefined} data-shortcut-pending={pending||undefined}
    >
      {[
        ["Properties", "properties", Building2],
        ["Dealers", "dealers", Users],
        ["Builders", "builders", Construction],
        ["Workers", "workers", Wrench],
        ["Professionals", "professionals", BriefcaseBusiness],
        ["Find Jobs", "jobs", Search],
        ["Building materials", "materials", BrickWall],
        ["Home loans", "finance-services", Landmark],
        ["Projects", "projects", Construction],
      ].map(([title, path, Icon],index) => {
        const Symbol = Icon as typeof Building2;
        const href=scopedLocationHref(`${prefix}/${path}`,place);
        const active=selection!==undefined?selection===path:pending?pending===href:pathname===`${prefix}/${path}`;
        const color={properties:"#2782b8",dealers:"#b57932",workers:"#c77725",professionals:"#5e67ad",jobs:"#a55c9b",materials:"#218d75","finance-services":"#b68525",projects:"#428eaa"}[String(path)]??"#bd8831";
        const animationStyle=animate?{"--shortcut-order":Math.min(index,5)} as CSSProperties:undefined;
        if(onSelect)return <button type="button" key={String(path)} style={animationStyle} aria-pressed={active} onClick={()=>onSelect(String(path))}><Symbol size={25} style={{color}} aria-hidden="true"/><span>{tabLabels[index]??String(title)}</span></button>;
        return (
          <Link prefetch={true} style={animationStyle} onPointerEnter={()=>router.prefetch(href)} onFocus={()=>router.prefetch(href)} onTouchStart={()=>router.prefetch(href)} onNavigate={()=>navigation.begin(href)} key={String(path)} aria-current={active?"page":undefined} href={href}>
            <Symbol size={25} style={{color}} aria-hidden="true"/>
            <span>{tabLabels[index]??String(title)}</span>
          </Link>
        );
      })}
    </nav>
  );
  return controls ? <div className={`market-width ${styles.shortcutFrame}`} data-shortcut-frame data-slider-frame>{links}<RailControls track={nav} controlsId={id} label="marketplace categories"/></div> : links;
}
export function QuickExplore({ locale }: { locale: string }) {
  const {place,ids}=useHomePropertyCategories();
  const prefix = localePrefix(locale);
  return (
    <><div className={styles.desktopTypes}><PropertyCategories locale={locale} title="Explore by property type"/></div><div className={`market-width ${styles.explore}`}>
      {ids.length>0&&<section className={styles.types} aria-labelledby="quick-property-types">
        <h2 id="quick-property-types">Explore by property type</h2>
        <HomeRail className={styles.typeRail} label="property types" stateKey="mobile-property-types" alwaysShowControls>
          {(
            [
              ["apartment", "Apartment"],
              ["villa", "Villa"],
              ["plot", "Plot"],
              ["commercial", "Commercial"],
            ] as const
          ).filter(([key])=>ids.includes(key)).map(([key, title]) => (
            <Link
              key={key}
              href={scopedLocationHref(`${prefix}/properties`,place,{types:propertyCategoryCards[key].join(",")})}
            >
              <Image
                fill
                sizes="(max-width:640px) 125px,220px"
                src={`/images/property-categories/${key}.png`}
                alt=""
              />
              <span>{title}</span>
            </Link>
          ))}
        </HomeRail>
      </section>}
    </div></>
  );
}
