"use client";
import Image from "next/image";
import Link from "next/link";
import {BadgeCheck, CalendarDays, House, MapPin, Phone, Star, Wrench} from "lucide-react";
import {useState, type PointerEvent} from "react";
import {imageSource} from "@/lib/image-source";
import {PropertyContact} from "@/features/marketplace/property-contact";
import type {FeaturedCard} from "./featured-profile-types";
import styles from "./featured-dealer-card.module.css";

function WhatsAppIcon() {
  return <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 11.6a8.5 8.5 0 0 1-12.8 7.3L3 20l1.2-4.5a8.5 8.5 0 1 1 16.3-3.9Z"/>
    <path d="m8.1 7.2 1.4-.1 1.1 2.6-.9 1.1a6.9 6.9 0 0 0 3.5 3.4l1.1-.9 2.5 1.2-.1 1.4c-.1.7-.8 1.2-1.5 1.2-4.7-.1-8.4-3.9-8.5-8.5 0-.7.7-1.4 1.4-1.4Z"/>
  </svg>;
}
const knownNumber=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value)&&value>=0;

export function FeaturedDealerCard({card,locale,variant="dealer",featured=true,directory=false,row=false}: {card:FeaturedCard;locale:string;variant?:"dealer"|"builder";featured?:boolean;directory?:boolean;row?:boolean}) {
  const builder=variant==="builder";
  const [failedCovers,setFailedCovers]=useState<string[]>([]),[failedLogo,setFailedLogo]=useState("");
  const cover=imageSource(card.cover)||"/images/property-placeholder.svg",logo=imageSource(card.logo);
  const fallback=imageSource(card.coverFallback);
  const photoUrl=[cover,fallback,"/images/property-placeholder.svg"].find((src):src is string=>Boolean(src&&!failedCovers.includes(src)))||"/images/property-placeholder.svg";
  const initials=card.name.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("");
  const profileHref=card.href,contact=card.contact;
  const locations=[...new Set((card.locations?.length?card.locations:[card.location]).filter((value):value is string=>Boolean(value?.trim())))].slice(0,3);
  const stats=[
    {value:card.saleCount,label:"Buy"},
    {value:card.rentCount,label:"Rent"},
    {value:card.yearsExperience,label:"Yrs Exp"},
  ];
  const rated=knownNumber(card.rating)&&card.rating>0&&card.rating<=5;
  function trackPointer(event:PointerEvent<HTMLElement>) {
    if(event.pointerType==="touch")return;
    const rect=event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--dealer-glow-x",`${event.clientX-rect.left}px`);
    event.currentTarget.style.setProperty("--dealer-glow-y",`${event.clientY-rect.top}px`);
  }
  const photoLabel=photoUrl==="/images/property-placeholder.svg"?"Property illustration":card.coverSource==="property"?`Property listed by ${card.name}`:card.coverSource==="office"?`${card.name} office photo`:`${card.name} cover photo`;
  const photo=<Image src={photoUrl} alt={photoLabel}
    fill sizes="(max-width:362px) 84vw,304px" unoptimized onError={()=>setFailedCovers(current=>current.includes(photoUrl)?current:[...current,photoUrl])}/>;
  const avatar=logo&&failedLogo!==logo?<Image src={logo} alt={`${card.name} account logo`} fill sizes="104px" unoptimized onError={()=>setFailedLogo(logo)}/>:<span aria-label={`${card.name} account initials`}>{initials}</span>;
  const visual = <><div className={styles.cover}>
      {profileHref?<Link href={profileHref} className={styles.coverLink} aria-label={`View ${card.name} profile`}>{photo}</Link>:photo}
      {featured&&<span className={styles.featured} data-shine="true"><Star size={10} fill="currentColor" aria-hidden="true"/>Featured</span>}
    </div>
    <div className={styles.identity}>
      {builder&&<svg className={styles.builderAccent} viewBox="0 0 100 74" aria-hidden="true"><path d="M0 0C14 34 35 58 94 70C42 70 9 49 0 28Z" fill="currentColor"/></svg>}
      {profileHref?<Link href={profileHref} className={styles.avatar} aria-label={`${card.name} profile`}>{avatar}</Link>:<span className={styles.avatar}>{avatar}</span>}
      {card.verified&&<span className={styles.verified} aria-label="Verified" title="Verified"><BadgeCheck size={19} fill="currentColor" aria-hidden="true"/><span>Verified</span></span>}
    </div>
  </>;
  return <article className={`${styles.card} ${styles.compact}${builder?` ${styles.builder}`:""}${directory?` ${styles.directory}`:""}${row?` ${styles.row}`:""}`} data-featured={featured||undefined} data-listing-id={card.href} data-directory={directory?'dealers':undefined} data-view={row?"list":"grid"} aria-label={card.name} onPointerMove={trackPointer}>
    {row ? <div className={styles.visual}>{visual}</div> : visual}
    <div className={styles.body}>
      <div className={styles.names}><h3 title={card.name}>{profileHref?<Link href={profileHref}>{card.name}</Link>:card.name}</h3>
        <p className={styles.agency} title={card.specialty}>{builder&&featured?"Featured":card.specialty||(builder?"Builder & developer":"Property dealer")}</p></div>
      <p className={styles.rating}>{rated?<><strong>{card.rating!.toFixed(1)}</strong><Star size={16} fill="currentColor" aria-hidden="true"/>
        {knownNumber(card.reviewCount)&&<span>({card.reviewCount.toLocaleString()} reviews)</span>}</>:<><Star size={16} aria-hidden="true"/><span className={styles.unavailable}>Rating not available</span></>}</p>
      <div className={styles.locationRow}>{locations.length>0&&<><MapPin className={styles.locationIcon} size={17} aria-hidden="true"/><ul className={styles.locations} aria-label="Areas served">{locations.map(location=><li key={location} title={location}>{location}</li>)}</ul></>}</div>
      {stats.length>0&&<dl className={styles.stats}>{stats.map(stat=>{
        const Icon=stat.label==="Rent"?Wrench:stat.label==="Yrs Exp"?CalendarDays:House;
        return <div key={stat.label} title={!knownNumber(stat.value)?`${stat.label==="Yrs Exp"?"Experience":stat.label+" count"} not provided`:undefined}><Icon className={styles.statIcon} size={21} aria-hidden="true"/><dd>{knownNumber(stat.value)?stat.value.toLocaleString():"—"}{stat.label==="Yrs Exp"&&knownNumber(stat.value)?" Yrs":""}</dd><dt>{stat.label==="Yrs Exp"?"Exp":stat.label}</dt></div>;
      })}</dl>}
      {contact&&<PropertyContact id={contact.id} locale={locale} advertiser={{id:contact.advertiserId,phone:contact.phone,whatsapp:contact.whatsapp,phoneEnquiry:false,whatsappEnquiry:false}}
        actionsClassName={styles.actions} renderActions={({enquire,reveal,busy,canEnquire})=><>
          {canEnquire&&<button type="button" className={styles.connect} aria-label={`Connect with ${card.name}`} aria-haspopup="dialog" disabled={busy} onClick={enquire}>Connect</button>}
          {contact.whatsapp&&<button type="button" className={styles.iconButton} aria-label={`WhatsApp contact for ${card.name}`} title="WhatsApp contact" aria-haspopup="dialog" disabled={busy} onClick={()=>reveal("whatsapp")}><WhatsAppIcon/></button>}
          {contact.phone&&<button type="button" className={styles.iconButton} aria-label={`View phone contact for ${card.name}`} title="View phone contact" aria-haspopup="dialog" disabled={busy} onClick={()=>reveal("phone")}><Phone size={22} aria-hidden="true"/></button>}
        </>}/>}
    </div>
  </article>;
}
