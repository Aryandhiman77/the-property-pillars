"use client";
import {usePathname, useRouter} from "next/navigation";
import {Suspense, useEffect, useRef} from "react";
import Link from "next/link";
import {useMarketplaceNavigation} from "@/features/marketplace/navigation-loading";
import Image from "next/image";
import {marketplaceTabLabels} from "@/i18n/marketplace-tab-labels";
import type {AppLocale} from "@/i18n/config";
import {PropertyCategories} from "./home-discovery-sections";
import { Building2, Construction, Wrench, BriefcaseBusiness, Users, Landmark, UserSearch, BrickWall } from "lucide-react";
import {
  localePrefix,
  propertyCategoryCards,
} from "@the-property-pillar/contracts";
import styles from "./quick-explore.module.css";
type ShortcutProps={locale:string;selection?:string;onSelect?:(path:string)=>void};
export function MarketplaceShortcuts(props:ShortcutProps) { return <Suspense><ShortcutLinks {...props}/></Suspense>; }
function ShortcutLinks({ locale,selection,onSelect }: ShortcutProps) {
  const prefix = localePrefix(locale);
  const tabLabels=marketplaceTabLabels(locale as AppLocale);
  const pathname=usePathname();
  const nav=useRef<HTMLElement>(null);
  const router=useRouter();
  const navigation=useMarketplaceNavigation();
  const pending=navigation.pending?.href??null;
  useEffect(()=>{const active=nav.current?.querySelector<HTMLElement>('[aria-current="page"]');if(active&&nav.current)nav.current.scrollTo({left:Math.max(0,active.offsetLeft-nav.current.clientWidth/2+active.clientWidth/2),behavior:pending||matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth"});},[pathname,pending]);
  return (
    <nav
      className={`market-width ${styles.shortcuts}`}
      aria-label="Explore marketplace" ref={nav} data-market-shortcuts data-shortcut-pending={pending||undefined}
    >
      {[
        ["Properties", "properties", Building2],
        ["Dealers", "dealers", Users],
        ["Builders", "builders", Construction],
        ["Workers", "workers", Wrench],
        ["Professionals", "professionals", BriefcaseBusiness],
        ["Job seekers", "jobs", UserSearch],
        ["Building materials", "materials", BrickWall],
        ["Home loans", "finance-services", Landmark],
        ["Projects", "projects", Construction],
      ].map(([title, path, Icon],index) => {
        const Symbol = Icon as typeof Building2;
        const href=`${prefix}/${path}`;
        const active=selection!==undefined?selection===path:pending?pending===href:pathname===`${prefix}/${path}`;
        const color={properties:"#2782b8",dealers:"#b57932",workers:"#c77725",professionals:"#5e67ad",jobs:"#a55c9b",materials:"#218d75","finance-services":"#b68525",projects:"#428eaa"}[String(path)]??"#bd8831";
        if(onSelect)return <button type="button" key={String(path)} aria-pressed={active} onClick={()=>onSelect(String(path))}><Symbol size={25} style={{color}} aria-hidden="true"/><span>{tabLabels[index]??String(title)}</span></button>;
        return (
          <Link prefetch={true} onPointerEnter={()=>router.prefetch(href)} onFocus={()=>router.prefetch(href)} onTouchStart={()=>router.prefetch(href)} onNavigate={()=>navigation.begin(href)} key={String(path)} aria-current={active?"page":undefined} href={`${prefix}/${path}`}>
            <Symbol size={25} style={{color}} aria-hidden="true"/>
            <span>{tabLabels[index]??String(title)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
export function QuickExplore({ locale }: { locale: string }) {
  const prefix = localePrefix(locale);
  return (
    <><div className={styles.desktopTypes}><PropertyCategories locale={locale} title="Explore by property type"/></div><div className={`market-width ${styles.explore}`}>
      <section className={styles.types} aria-labelledby="quick-property-types">
        <h2 id="quick-property-types">Explore by property type</h2>
        <div>
          {(
            [
              ["apartment", "Apartment"],
              ["villa", "Villa"],
              ["plot", "Plot"],
              ["commercial", "Commercial"],
            ] as const
          ).map(([key, title]) => (
            <Link
              key={key}
              href={`${prefix}/properties?${new URLSearchParams({ types: propertyCategoryCards[key].join(",") })}`}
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
        </div>
      </section>
    </div></>
  );
}
