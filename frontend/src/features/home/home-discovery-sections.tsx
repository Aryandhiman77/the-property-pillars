"use client";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {ContentCardSkeletons} from "@/components/ui/content-skeleton";

import {localePrefix} from "@the-property-pillar/contracts";
import MuiButton from "@mui/material/Button";

import {useId, useState} from "react";
import Image from "next/image";
import Link from "next/link";
import {ArrowRight, ArrowUpRight, ChartNoAxesColumnIncreasing, House} from "lucide-react";
import {propertyBudgetBoundaries, propertyBudgetTiers, propertyCategoryCards, type ArticleNavigation, type ArticleTopic} from "@the-property-pillar/contracts";
import {populatedArticleTopics} from "@/features/articles/article-navigation";
import {populatedPropertyCategories,type PropertyCategoryCounts} from "./home-browse-state";
import {useTranslations} from "next-intl";
import {Skeleton} from "@/components/ui/loading-skeleton";
import type {ArticleCardData} from "@/features/articles/types";
import {ArticleCard} from "@/features/articles/article-cards";
import {useDiscoveryLocation as useSiteLocation} from "@/features/location/use-discovery-location";
import {discoveryLocationScopeParams,scopedLocationHref} from "@/features/location/discovery-location";
import type {Listing} from "@/features/marketplace/directory";
import {useListingQuery} from "@/features/marketplace/use-listing-query";
import {imageSource} from "@/lib/image-source";
import {FeaturedProfileSection, type FeaturedCard} from "./featured-profile-section";
import {FeaturedDealerCard} from "./featured-dealer-card";
import type {FeaturedContact,FeaturedDealerIdentity} from "./featured-profile-types";
import {HomeRail} from "./home-rail";
import styles from "./home-sections.module.css";

function useHomeFeed<T>(path: string,waitForLocation=false) {
  const result=useListingQuery<T>(path,{waitForLocation});
  return result.data??(result.error?null:undefined);
}

export function useHomePropertyCategories() {
  const {place} = useSiteLocation();
  const catalogue=useCatalogue("PROPERTY_TYPE",{country:place?.countryCode});
  const query = discoveryLocationScopeParams(place);
  const counts = useHomeFeed<PropertyCategoryCounts>("/public/properties/categories?" + query,true);
  const ids=populatedPropertyCategories(counts,catalogue.items?.map(row=>row.code));
  return {place,catalogue,counts,ids};
}
export function PropertyCategories({locale,title}: {locale: string;title?:string}) {
  const heading = useId();
  const t = useTranslations("HomeDiscovery");
  const {place,catalogue,counts,ids}=useHomePropertyCategories();
  if(!ids.length)return null;
  return <section className={`market-width market-architecture-backdrop ${styles.section} ${styles.compactSection}`} aria-labelledby={heading}>
    <header className={styles.heading}><div><h2 id={heading}>{title??t("categories")}</h2>{place?.city && <p>{place.city}</p>}</div></header>
    <HomeRail className={styles.categoryRail} label="property categories" alwaysShowControls>
      {ids.map((id) => {
        const filters = new URLSearchParams();
        filters.set("types", (catalogue.items?catalogue.items.filter(row=>(propertyCategoryCards[id] as readonly string[]).includes(row.code)).map(row=>row.code):propertyCategoryCards[id]).join(","));
        return <Link key={id} className={`${styles.category} ${styles[id]}`} href={scopedLocationHref(`${localePrefix(locale)}/properties?${filters}`,place)}>
          <div className={styles.categoryCopy}><h3>{t(id)}</h3>
            {counts ? <p>{t("propertyCount", {count: Number(counts[id])})}</p> : counts === undefined ? <Skeleton className={styles.countPlaceholder} /> : null}
          </div>
          <div className={styles.categoryImage} aria-hidden="true">
            <Image src={`/images/property-categories/${id}.png`} alt="" fill sizes="(max-width: 340px) 82vw, (max-width: 963px) 260px, (max-width: 1185px) 27vw, 360px" />
          </div>
        </Link>;
      })}
    </HomeRail>
  </section>;
}

type BuilderCard = {id:string;name:string;logo:string|null;cover:string|null;count:number;cities:number;projects:number;
  contact?:FeaturedContact;
  location:string|null;established:number|null;verified:boolean;featured:boolean;coverUrl?:string;locations?:string[];agencyName?:string;saleCount?:number;rentCount?:number;yearsExperience?:number;
  coverSource?:"profile"|"office"|"property";coverFallbackUrl?:string;whatsappHref?:string;rating?:number;reviewCount?:number};

export function TopBuilders({locale,featuredOnly=false}: {locale: string;featuredOnly?:boolean}) {
  const {place}=useSiteLocation();
  const feed = useHomeFeed<BuilderCard[]>(scopedLocationHref("/public/top-builders",place),true);
  const builders=featuredOnly?feed?.filter(builder=>builder.featured):feed;
  if(featuredOnly&&!builders?.length)return null;
  if (builders === null || builders?.length === 0) return null;
  return <section className={`market-width ${styles.builderSection}`} aria-labelledby="top-builders">
    <header className={styles.builderHeading}><h2 id="top-builders">{featuredOnly?"Featured builders":"Top builders"}</h2><p>Explore developers and their published properties.</p><Link href={scopedLocationHref(`${localePrefix(locale)}/builders`,place)}>View all builders <ArrowUpRight size={16}/></Link></header>
    {builders ? <HomeRail className={styles.builderRail} label="top builders" headerControls>
      {builders.map(builder => {
          const href=`${localePrefix(locale)}/advertisers/${encodeURIComponent(builder.id)}`;
          return <FeaturedDealerCard key={builder.id} locale={locale} variant="builder" featured={builder.featured} card={{name:builder.name,verified:builder.verified,contact:builder.contact,
            logo:imageSource(builder.logo),cover:imageSource(builder.coverUrl)||imageSource(builder.cover),specialty:builder.agencyName,
            coverSource:builder.coverSource,coverFallback:imageSource(builder.coverFallbackUrl),whatsappHref:builder.whatsappHref,rating:builder.rating,reviewCount:builder.reviewCount,
            location:builder.location??undefined,locations:builder.locations,saleCount:builder.saleCount,rentCount:builder.rentCount,
            yearsExperience:builder.yearsExperience,propertyCount:builder.count,href,contactHref:href+"#property-actions"}}/>;
      })}
    </HomeRail> : <ContentCardSkeletons kind="dealer" layout="rail" count={3} label="Loading top builders"/>}
  </section>;
}

export function FeaturedDealers({locale, extra=[]}: {
  locale:string; extra?:FeaturedDealerIdentity[];
}) {
  const t=useTranslations("HomeDiscovery");
  const {place}=useSiteLocation();
  const dealers=useHomeFeed<Listing[]>(scopedLocationHref("/public/dealers",place,{featured:"1",limit:"12"}),true);
  const entries=dealers ?? [];
  const month=new Intl.DateTimeFormat(locale,{month:"short",year:"numeric",timeZone:"UTC"});
  const count=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)&&value>=0?value:undefined;
  const cards:FeaturedCard[]=entries.map(({id,data,title})=>{
    const slug=String(data.slug || id);
    const href=typeof data.profileId==="string"&&Number(data.propertyCount)>0?`${localePrefix(locale)}/advertisers/${encodeURIComponent(data.profileId)}`:`${localePrefix(locale)}/dealer/${encodeURIComponent(slug)}`;
    const name=String(data.dealerName || title);
    const business=data.businessProfile&&typeof data.businessProfile==="object"&&!Array.isArray(data.businessProfile)?data.businessProfile as Record<string,unknown>:{};
    const whatsapp=typeof business.whatsapp==="string"&&/^\+[1-9]\d{6,14}$/.test(business.whatsapp)?business.whatsapp.slice(1):undefined;
    const locations=Array.isArray(data.locations)?data.locations.filter((value):value is string=>typeof value==="string"&&Boolean(value.trim())):[];
    return {name,href,contact:data.contact as FeaturedContact|undefined,verified:Boolean(data.businessProfile),logo:imageSource(data.logoUrl),cover:imageSource(data.coverUrl),
      locations:locations.length?locations:Array.isArray(data.citiesServed)?data.citiesServed.filter((value):value is string=>typeof value==="string"):undefined,
      saleCount:count(data.saleCount),rentCount:count(data.rentCount),propertyCount:count(data.propertyCount),yearsExperience:count(data.yearsExperience),
      rating:count(data.rating),reviewCount:count(data.reviewCount),whatsappHref:typeof data.whatsappHref==="string"?data.whatsappHref:whatsapp?"https://wa.me/"+whatsapp:undefined,
      coverSource:data.coverSource==="profile"||data.coverSource==="office"||data.coverSource==="property"?data.coverSource:undefined,coverFallback:imageSource(data.coverFallbackUrl),
      location:typeof data.city==="string"?data.city:undefined,
      specialty:typeof data.agencyName==="string" ? data.agencyName : undefined,
      membership:typeof data.memberSince==="string"?t("memberSince",{date:month.format(new Date(data.memberSince))}):undefined,
      activity:Number(data.weeklyEnquiries)>0?t("weeklyEnquiries",{count:Number(data.weeklyEnquiries)}):undefined,
      detail:t("propertyCount",{count:Number(data.propertyCount)||0}),contactHref:href+"#property-actions",
      listingsHref:`${localePrefix(locale)}/properties?${new URLSearchParams({dealer:slug})}`};
  });
  for(const person of extra){
    if(entries.some(({id,data})=>id===person.id || data.profileId===person.id || person.path==="dealer/"+(data.slug||id)))continue;
    const href=person.path?`${localePrefix(locale)}/${person.path}`:undefined;
    cards.push({name:person.fullName,contact:person.contact,verified:person.verified,logo:imageSource(person.profileLogoUrl),cover:imageSource(person.coverUrl),location:person.profileLocation??undefined,
      coverSource:person.coverSource,coverFallback:imageSource(person.coverFallbackUrl),whatsappHref:person.whatsappHref,rating:person.rating,reviewCount:person.reviewCount,
      locations:person.locations,specialty:person.agencyName,saleCount:person.saleCount,rentCount:person.rentCount,yearsExperience:person.yearsExperience,propertyCount:person.propertyCount,
      href,contactHref:href?href+"#property-actions":undefined});
  }
  return <FeaturedProfileSection group="dealers" locale={locale} cards={cards}/>;
}

export function BrowseByBudget({locale}: {locale: string}) {
  const heading = useId();
  const t = useTranslations("HomeDiscovery");
  const {place}=useSiteLocation();
  const counts=useHomeFeed<Partial<Record<typeof propertyBudgetTiers[number],number>>>("/public/properties/navigation/budgets?"+discoveryLocationScopeParams(place),true);
  const tiers=counts?propertyBudgetTiers.filter(tier=>Number(counts[tier])>0):propertyBudgetTiers;
  const {midStarts, luxuryAbove} = propertyBudgetBoundaries;
  const price = new Intl.NumberFormat(locale === "en" ? "en-IN" : locale, {style: "currency", currency: "INR", maximumFractionDigits: 0});
  const ranges = [`< ${price.format(midStarts)}`, `${price.format(midStarts)} – ${price.format(luxuryAbove)}`, `> ${price.format(luxuryAbove)}`];
  if(counts===null||!tiers.length)return null;
  return <section className={`market-width market-architecture-backdrop ${styles.section}`} aria-labelledby={heading}>
    <div className={styles.budgetPanel}>
      <div className={styles.budgetLead}><span className={styles.budgetArtwork} aria-hidden="true"><ChartNoAxesColumnIncreasing size={64} /><House size={55} /></span>
        <p>{t("budgetPrompt")}</p></div>
      <div className={styles.budgetCard}>
        <header><h2 id={heading}>{t("budget")}</h2><p>{t("budgetDescription")}</p></header>
        {counts===undefined?<div role="status" aria-label={t("budget")}>{propertyBudgetTiers.map(tier=><div key={tier} className={styles.budgetRow}><Skeleton className={styles.countPlaceholder}/></div>)}</div>:tiers.map(budget => {const i=propertyBudgetTiers.indexOf(budget);return <Link key={budget} className={styles.budgetRow}
          href={scopedLocationHref(`${localePrefix(locale)}/properties`,place,{budget,intent:"SALE",currency:"INR"})}>
          <span className={styles.rupeeMedallion} aria-hidden="true">{"₹".repeat(i + 1)}</span>
          <span><strong>{t(budget)}</strong><small><bdi>{ranges[i]}</bdi> / {t("sqft")}</small></span><ArrowRight size={18} aria-hidden="true" />
        </Link>;})}
      </div>
    </div>
  </section>;
}

type ArticleFeed = {items: ArticleCardData[]; total: number};

function HomeArticleFeed({locale, topic}: {locale: string; topic: ArticleTopic}) {
  const t = useTranslations("Articles");
  const feed = useHomeFeed<ArticleFeed>(`/public/articles?${new URLSearchParams({locale, topic, limit: "12"})}`);
  if (feed === undefined) return <ContentCardSkeletons kind="article" layout="rail" count={4} label={t("title")}/>;
  if (!feed?.items.length) return feed === null ? <p className={styles.articleEmpty} role="status">{t("actionFailed")}</p> : null;
  return <HomeRail className={styles.articleRail} label="articles">
    {feed.items.map((article) => <ArticleCard key={article.id} article={article} locale={locale} compact />)}
  </HomeRail>;
}

export function TopHomeArticles({locale}: {locale: string}) {
  const heading = useId();
  const t = useTranslations("HomeDiscovery");
  const [selected, setSelected] = useState<ArticleTopic>();
  const recent = useHomeFeed<ArticleFeed>(`/public/articles?${new URLSearchParams({locale, limit: "12"})}`);
  const navigation = useHomeFeed<ArticleNavigation>("/public/articles/navigation/facets");
  if (!recent?.items.length) return null;
  const topics = populatedArticleTopics(navigation, recent.items);
  const topic = selected && topics.includes(selected) ? selected : topics.includes("NEWS") ? "NEWS" : topics[0];
  if (!topic) return null;
  return <section className={`market-width market-architecture-backdrop ${styles.section} ${styles.editorial}`} aria-labelledby={heading}>
    <header className={styles.heading}>
      <h2 id={heading}>{t("articles")}</h2>
      <Link className={styles.sectionLink} href={`${localePrefix(locale)}/articles`}>{t("articleLink")} <ArrowUpRight size={17} aria-hidden="true" /></Link>
    </header>
    <div className={styles.articleTabs} role="group" aria-label={t("articleCategories")}>
      {topics.map((key) => <MuiButton key={key} type="button" aria-pressed={key === topic} onClick={() => setSelected(key)}>{t(key)}</MuiButton>)}
    </div>
    <div key={topic} className={styles.issueFeed}><HomeArticleFeed locale={locale} topic={topic} /></div>
  </section>;
}
