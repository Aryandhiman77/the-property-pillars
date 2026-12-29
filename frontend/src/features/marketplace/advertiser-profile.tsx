"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight,BadgeCheck, Building2, MapPin,MessageCircle,Globe,Facebook,Instagram,Linkedin,Youtube,ShieldCheck } from "lucide-react";
import {useListingQuery} from "./use-listing-query";
import {listingPage,updateListingSearch,useListingSearch} from "./use-listing-search";
import { imageSource, safeHttpUrl } from "@/lib/image-source";
import { ProfileContentSkeleton } from "@/components/ui/content-skeleton";
import { CompactPropertyCard, ListingCard, type Listing } from "./directory";
import {ListingActions} from "./listing-actions";
import { ListingGridSkeleton } from "./listing-grid-skeleton";
import { PropertyGallery } from "./property-gallery";
import { PropertyContact } from "./property-contact";
import {OfficeLocation, type BusinessOffice} from "./office-location";
import {AdvertiserReviews} from "./advertiser-reviews";
import {ReportProblem} from "./property-report";
import css from "./advertiser-profile.module.css";
import {MaterialSupplierProfile} from "@/features/materials/supplier-profile";
import {MarketplaceBreadcrumbs} from "./marketplace-shell";
import {WorkerContactActions} from "@/features/skilled-services/worker-contact-actions";
import {ProfessionalPublicServices} from "@/features/profiles/professional-services";

export type Profile = {
  verified:boolean;
  featured:boolean;
  name: string;
  representative: string;
  role: string;
  directory?:"professionals"|"workers"|"materials";
  logo?: string;
  cover?:string;
  about?: string;
  aboutMe?:string;
  establishedYear?:number|null;
  establishedMonth?:string|null;
  yearsExperience?:number|null;
  legalName?:string|null;
  completedProjects?:number|null;
  ongoingProjects?:number|null;
  companyRegistration?:string|null;
  builderProfileId?:string;
  registration?:{number?:string|null;authority?:string|null;issued?:string|null;expires?:string|null};
  social?:{facebook?:string|null;instagram?:string|null;linkedin?:string|null;youtube?:string|null};
  website?: string;
  whatsappUrl?:string;
  office?: BusinessOffice;
  businessEmail?: string;
  gallery: {url:string;title:string}[];
  memberSince: string;
  cities: string[];
  localities: string[];
  markets?:string[];
  specializations: string[];
  professional?:{serviceDetails?:string|null;availability?:string|null;qualifications:string[];credentials:string[]};
  brands?:string[];
  worker?:{rate:number|null;currency:string|null;rateType:string|null;availability:string|null;skillLevel:string|null;travel?:boolean;busy?:boolean;workerType?:string|null;teamSize?:number|null;radius?:number|null;rates?:{basis:string;amount:number;currency:string}[];additionalSkills?:{id:string;name:string}[]};
  total: number;
  sale: number;
  rent: number;
  contact: {
    id: string;
    masked?:string;
    phone: boolean;
    whatsapp: boolean;
    phoneEnquiry: boolean;
    whatsappEnquiry: boolean;
  };
};
type Properties = { items: Listing[]; total: number; pageSize: number };
function useSection<T>(path: string|null) {
  const [attempt, retry] = useState(0);
  const result=useListingQuery<T>(path,{retry:attempt});
  return {
    data:result.data,error:!result.data?result.error?.message:undefined,
    retry: () => retry((n) => n + 1),
  };
}

export function AdvertiserProfile({
  id,
  locale,
}: {
  id: string;
  locale: string;
}) {
  const search=useListingSearch(),page=listingPage(search.get('listingsPage'));
  const [galleryOpen,setGalleryOpen] = useState(false);
  const [badLogo, setBadLogo] = useState(false);
  const profile = useSection<Profile>(
    "/public/listing-profiles/" + encodeURIComponent(id),
  );
  const p = profile.data;
  const directory=p?.directory??"properties";
  const listings = useSection<Properties>(p&&p.role!=="VENDOR"?"/public/"+directory+"/search?"+new URLSearchParams({advertiser:id,page:String(page)}):null);
  const items = listings.data;
  const logo =
    p?.logo &&
    (/^\/api\/v1\/profiles\/files\/[\w-]+$/.test(p.logo)
      ? p.logo
      : imageSource(p.logo));
  const gallery = (p?.gallery ?? []).map(photo => ({url:imageSource(photo.url),alt:photo.title,caption:photo.title})).filter(photo=>photo.url);
  const website = safeHttpUrl(p?.website);
  const whatsappUrl=p?.whatsappUrl&&/^https:\/\/wa\.me\/\d{7,15}$/.test(p.whatsappUrl)?p.whatsappUrl:undefined;
  const role =
    p?.role === "DEALER"
      ? "Property dealer"
      : p?.role === "BUILDER"
        ? "Builder"
        : p?.role==="PROFESSIONAL"?"Professional":p?.role==="BLUE_COLLAR_WORKER"?"Skilled worker":p?.role==="VENDOR"?"Material vendor":"Property owner";
  const listingTitle=directory==="professionals"?"Listed services":directory==="materials"?"Material listings":directory==="workers"?"Worker listings":"Listed properties";
  const areas = p && [...new Set([...p.cities, ...p.localities,...(p.markets??[])])];
  const socialLinks=p?([
    ["Facebook",p.social?.facebook,Facebook],["Instagram",p.social?.instagram,Instagram],
    ["LinkedIn",p.social?.linkedin,Linkedin],["YouTube",p.social?.youtube,Youtube],
  ] as const).flatMap(([label,value,Icon])=>{const href=safeHttpUrl(value);return href?[{label,href,Icon}]:[]}):[];
  function dateLabel(value?:string|null){
    if(!value)return undefined;
    const date=new Date(value.length===7?value+"-01T00:00:00Z":value);
    return Number.isNaN(date.valueOf())?undefined:new Intl.DateTimeFormat(locale,{month:"long",year:"numeric",...(value.length>=10?{day:"numeric" as const}:{}),timeZone:"UTC"}).format(date);
  }
  const facts=p?[
    ["Legal business name",p.legalName],
    ["Established",dateLabel(p.establishedMonth)||p.establishedYear],
    ["Experience",!p.worker&&typeof p.yearsExperience==="number"?`${p.yearsExperience} ${p.yearsExperience===1?"year":"years"}`:undefined],
    ["Completed projects",p.completedProjects],["Ongoing projects",p.ongoingProjects],
    ...(p.worker?[["Rate",p.worker.rate!=null&&p.worker.rate>0&&p.worker.currency?new Intl.NumberFormat(locale,{style:'currency',currency:p.worker.currency}).format(p.worker.rate)+(p.worker.rateType?' · '+p.worker.rateType:''):undefined],["Availability",p.worker.availability],["Works as",p.worker.workerType],["Team size",p.worker.teamSize],["Service radius",p.worker.radius?`${p.worker.radius} km`:undefined],["Willingness to travel",p.worker.travel===true?"Yes":"No"]]:[]),
    ["Company registration number",p.companyRegistration],
  ].filter(([,value])=>value!==undefined&&value!==null&&value!==""):[];
  function move(next: number) {
    updateListingSearch({listingsPage:next>1?String(next):''},true);
    document
      .getElementById("advertiser-properties")
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  }
  if(p?.role==="VENDOR")return <><MarketplaceBreadcrumbs locale={locale} homeIcon parents={[{title:"Construction materials",href:`${localePrefix(locale)}/materials`},{title:"Suppliers",href:`${localePrefix(locale)}/materials/suppliers`}]} current={p.name}/><MaterialSupplierProfile id={id} locale={locale} profile={p}/></>;
  return (
    <div className={css.page}>
      <MarketplaceBreadcrumbs locale={locale} parent={p?.role==="BUILDER"?{title:"Builders",href:`${localePrefix(locale)}/builders`}:p?.role==="DEALER"?{title:"Property dealers",href:`${localePrefix(locale)}/dealers`}:p?.role==="BLUE_COLLAR_WORKER"?{title:"Skilled workers",href:`${localePrefix(locale)}/workers`}:{title:"Properties",href:`${localePrefix(locale)}/properties`}} current={p?.name??"Advertiser profile"}/>
      {profile.error ? (
        <section role="alert">
          <p>{profile.error}</p>
          <button onClick={profile.retry}>Retry profile</button>
        </section>
      ) : !p ? (
        <section aria-label="Advertiser profile">
          <ProfileContentSkeleton/>
        </section>
      ) : (
        <>
          <header className={css.hero} data-worker={p.role==="BLUE_COLLAR_WORKER"||undefined} data-featured={p.featured || undefined}>
            {p.featured && <small className={css.featuredLabel} data-shine="true">Featured</small>}
            {p.role!=="BLUE_COLLAR_WORKER"&&<div className={css.heroCover}><Image src={imageSource(p.cover)||"/images/profile-cover-placeholder.svg"} alt={`${p.name} cover photo`} fill sizes="(max-width:700px) 100vw,1200px" unoptimized onError={event=>{event.currentTarget.src="/images/profile-cover-placeholder.svg";}}/></div>}
            <div className={css.heroSummary}>
            <div className={css.identity}>
              <div className={css.logo}>
                {logo && !badLogo ? (
                  <Image
                    unoptimized
                    src={logo}
                    alt={p.name + " logo"}
                    width={100}
                    height={100}
                    onError={() => setBadLogo(true)}
                  />
                ) : (
                  <Image src="/images/account-avatar-placeholder.svg" width={100} height={100} alt="Account logo placeholder"/>
                )}
              </div>
              <div>
                <p className={css.role}>
                  <Building2 size={16} />
                  {role}
                </p>
                <h1>{p.name} {p.verified && <BadgeCheck className="market-verified" size={18} aria-label="Verified profile"/>}</h1>
                {p.representative !== p.name && <p>{p.representative}</p>}
                {p.cities.length > 0 && (
                  <p className={css.location}>
                    <MapPin size={16} />
                    {p.cities.join(", ")}
                  </p>
                )}
              </div>
            </div>
            <dl className={css.stats}>
              {[
                [p.total, p.directory?"Published listings":"Published properties"],
                ...(!p.directory?[[p.sale, "For sale"],[p.rent, "For rent / lease"]]:[]),
              ].map(([value, label]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            </div>
          </header>
          <div className={css.info}>
            <section className={css.panel}>
              <h2>About {p.name}</h2>
              {p.about && <p>{p.about}</p>}
              {p.aboutMe&&p.aboutMe!==p.about&&<><h3>About the account</h3><p>{p.aboutMe}</p></>}
              <p>
                Member since{" "}
                {new Intl.DateTimeFormat(locale, {
                  month: "long",
                  year: "numeric",
                }).format(new Date(p.memberSince))}
              </p>
              {facts.length>0&&<dl className={css.facts}>{facts.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
              {p.specializations.length > 0 && (
                <><h3>Specializations</h3><ul className={css.areas}>{p.specializations.map(value=><li key={value}>{value}</li>)}</ul></>
              )}
              {p.role==="PROFESSIONAL"&&p.contact.id&&<ProfessionalPublicServices listingId={p.contact.id} name={p.name} locale={locale}/>}
              {p.worker&&<>{Boolean(p.worker.additionalSkills?.length)&&<><h3>Additional skills</h3><ul className={css.areas}>{p.worker.additionalSkills!.map(skill=><li key={skill.id}>{skill.name}</li>)}</ul></>}{Boolean(p.worker.rates?.length)&&<><h3>Service rates</h3><ul>{p.worker.rates!.map(rate=><li key={rate.basis}>{new Intl.NumberFormat(locale,{style:"currency",currency:rate.currency,maximumFractionDigits:2}).format(rate.amount)} / {rate.basis}</li>)}</ul></>}<p><Link href={`${localePrefix(locale)}/professionals`}>Browse professional services</Link></p></>}
              {p.role==="PROFESSIONAL"&&<p><Link href={`${localePrefix(locale)}/workers`}>Find skilled workers for installation and repairs</Link></p>}
              {p.professional&&<>{p.professional.serviceDetails&&<p>{p.professional.serviceDetails}</p>}{p.professional.availability&&<p>Availability: {p.professional.availability}</p>}{p.professional.qualifications.length>0&&<><h3>Qualifications</h3><ul>{p.professional.qualifications.map(value=><li key={value}>{value}</li>)}</ul></>}{p.professional.credentials.length>0&&<><h3>Relevant credentials</h3><ul>{p.professional.credentials.map(value=><li key={value}>{value}</li>)}</ul></>}</>}
              {p.role === "BUILDER" && p.builderProfileId && <p><Link href={`${localePrefix(locale)}/projects?builderId=${encodeURIComponent(p.builderProfileId)}`}>View builder projects <ArrowUpRight size={15} aria-hidden="true"/></Link></p>}
              {Boolean(p.brands?.length)&&<><h3>Brands supplied</h3><ul className={css.areas}>{p.brands!.map(value=><li key={value}>{value}</li>)}</ul></>}
              {areas && areas.length > 0 && (
                <>
                  <h3>Operates in</h3>
                  <ul className={css.areas}>
                    {areas.map((area) => (
                      <li key={area}>{area}</li>
                    ))}
                  </ul>
                </>
              )}
            </section>
              <section className={css.panel} id="property-actions">
                {p.worker&&<WorkerContactActions worker={{id,name:p.name,trade:p.specializations[0]||"Skilled worker",travel:p.worker.travel===true,busy:p.worker.busy===true,locale}} hasPhone={p.contact.phone} masked={p.contact.masked}/>}
                <h2>Contact {p.name}</h2>
              {p.businessEmail && <a href={"mailto:"+p.businessEmail}>{p.businessEmail}</a>}
              <div className={css.contactLinks}>
                {whatsappUrl&&<a className={css.whatsapp} href={whatsappUrl} target="_blank" rel="noopener noreferrer"><MessageCircle size={18}/>WhatsApp</a>}
                {website&&<a className={css.website} href={website} target="_blank" rel="noopener noreferrer"><Globe size={18}/>Visit website</a>}
              </div>
              {socialLinks.length>0&&<nav className={css.socialLinks} aria-label="Social media">{socialLinks.map(({label,href,Icon})=><a key={label} href={href} target="_blank" rel="noopener noreferrer"><Icon size={17} aria-hidden="true"/>{label}</a>)}</nav>}
              {!p.worker&&p.contact.id?(p.directory?<ListingActions kind={p.directory} id={p.contact.id} title={p.name} locale={locale} hasPhone={p.contact.phone} maskedPhone={p.contact.masked}/>:<PropertyContact
                key={p.contact.id}
                id={p.contact.id}
                locale={locale}
                masked={p.contact.masked}
                advertiser={{ ...p.contact, whatsapp:!whatsappUrl&&p.contact.whatsapp, id }}
              />):<p>No active listing is available for a new inquiry.</p>}
            </section>
          </div>
          {p.registration&&<section className={css.panel} aria-label="RERA registration">
            <h2><ShieldCheck size={22} aria-hidden="true"/>RERA registration</h2>
            <dl className={css.facts}>{[
              ["Registration number",p.registration.number],["Registration authority",p.registration.authority],
              ["Issued",dateLabel(p.registration.issued)],["Valid until",dateLabel(p.registration.expires)],
            ].filter(([,value])=>Boolean(value)).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          </section>}
          <OfficeLocation office={p.office} name={p.name} worker={p.role==="BLUE_COLLAR_WORKER"}/>
          <ReportProblem target="advertisers" id={id} title={p.name}/>
          {["DEALER","BUILDER","PROFESSIONAL","BLUE_COLLAR_WORKER","VENDOR"].includes(p.role)&&<AdvertiserReviews key={id} id={id} locale={locale}/>}
          {gallery.length > 0 && <details className={css.gallery} onToggle={event=>setGalleryOpen(event.currentTarget.open)}>
            <summary>Property gallery ({gallery.length})</summary>
            {galleryOpen && <PropertyGallery title={p.name} sources={gallery.map(photo=>photo.url)} metadata={gallery}/>}
          </details>}
        </>
      )}
      <section id="advertiser-properties" className={css.properties}>
        <h2>{listingTitle}</h2>
        {listings.error ? (
          <div role="alert">
            <p>{listings.error}</p>
            <button onClick={listings.retry}>Retry listings</button>
          </div>
        ) : !items ? (
          <ListingGridSkeleton kind={directory} />
        ) : items.items.length ? (
          <div className={css.grid}>
            {items.items.map((item) => directory==="properties"?<CompactPropertyCard key={item.id} item={item} locale={locale} />:<ListingCard key={item.id} item={item} kind={directory} locale={locale}/>)}
          </div>
        ) : (
          <p>No published listings.</p>
        )}
        {items && items.total > items.pageSize && (
          <nav aria-label="Advertiser property pages" className={css.pages}>
            <button disabled={page === 1} onClick={() => move(page - 1)}>
              Previous
            </button>
            <span>
              Page {page} of {Math.ceil(items.total / items.pageSize)}
            </span>
            <button
              disabled={page * items.pageSize >= items.total}
              onClick={() => move(page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}
