"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Image from "next/image";
import Link from "next/link";
import {ArrowUpRight, BadgeCheck, Building2, DraftingCompass, House, MapPin, Star} from "lucide-react";
import {useTranslations} from "next-intl";
import {HomeRail} from "./home-rail";
import {useSiteLocation} from "@/features/location/site-location";
import {scopedLocationHref} from "@/features/location/discovery-location";
import {FeaturedDealerCard} from "./featured-dealer-card";
import type {FeaturedCard} from "./featured-profile-types";
export type {FeaturedCard} from "./featured-profile-types";
import styles from "./featured-profile-section.module.css";

const groups = {
  dealers: {title:"Featured Dealers", browse:"Browse dealers", path:"dealers", icon:House, cover:"/images/daylight/banners/dealers.webp"},
  builders: {title:"Featured builders", browse:"Browse projects", path:"projects", icon:Building2, cover:"/images/daylight/banners/projects.webp"},
  professionals: {title:"Featured professionals", browse:"Browse professionals", path:"professionals", icon:DraftingCompass, cover:"/images/daylight/banners/professionals.webp"},
};
type Group = keyof typeof groups;

export function FeaturedProfileSection({group, locale, cards}:{
  group:Group; locale:string; cards:FeaturedCard[];
}) {
  const {title,browse,path,icon:Icon,cover}=groups[group];
  const t=useTranslations("Articles");
  const {place}=useSiteLocation();
  if (!cards.length) return null;
  return <section id={"featured-"+group} aria-labelledby={"featured-"+group+"-title"} className={styles.group} data-group={group}>
    <header className={styles.heading}>
      <div className={styles.title}>{group!=="dealers"&&<span className={styles.icon}><Icon size={22} aria-hidden="true"/></span>}
        <h2 id={"featured-"+group+"-title"}>{title}</h2></div>
      <Link href={scopedLocationHref(`${localePrefix(locale)}/${group==="builders"?"properties":path}`,place,group==="builders"?{postedBy:"BUILDER"}:{featured:"1"})} className={styles.browse}>{group==="builders"?"Browse builder properties":browse}<ArrowUpRight size={16}/></Link>
    </header>
    <HomeRail label={title.toLowerCase()} className={styles.rail}>
      {cards.map(card=>{
        if(group==="dealers")return <FeaturedDealerCard key={card.href??card.name} card={card} locale={locale}/>;
        if(group==="builders")return <FeaturedDealerCard key={card.href??card.name} card={card} locale={locale} variant="builder"/>;
        const initials=card.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("");
        return <article key={card.href ?? card.name} className={styles.card}>
          <div className={styles.cover}><Image src={card.cover || cover} fill sizes="(max-width:600px) 84vw,(max-width:960px) 48vw,400px" alt="" unoptimized={Boolean(card.cover && !card.cover.startsWith("/images/"))}/>
            <span className={styles.badge} data-shine="true"><Star size={12} fill="currentColor" aria-hidden="true"/>Featured</span>
          </div>
          <div className={styles.body}>
            <span className={styles.logo} aria-hidden="true">{card.logo?<Image src={card.logo} width={50} height={50} unoptimized alt=""/>:initials}</span>
            <h3>{card.href?<Link href={card.href}>{card.name}</Link>:card.name} {card.verified && <BadgeCheck className="market-verified" size={16} aria-label="Verified profile"/>}</h3>
            {card.specialty && <p>{card.specialty}</p>}
            {card.membership && <small>{card.membership}</small>}{card.activity && <small>{card.activity}</small>}
          </div>
          {(card.location||card.detail) && <footer className={styles.meta}>
            {card.location && <span><MapPin size={15} aria-hidden="true"/>{card.location}</span>}
            {card.detail && (card.listingsHref?<Link href={card.listingsHref}>{card.detail} <ArrowUpRight size={14}/></Link>:<span>{card.detail}</span>)}
          </footer>}
          {card.contactHref && <Link className={styles.contact} href={card.contactHref}>{t("contactDealer")} <ArrowUpRight size={14}/></Link>}
        </article>;
      })}
    </HomeRail>
  </section>;
}
