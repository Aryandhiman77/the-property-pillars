"use client";
import {usePathname} from "next/navigation";
import {unlocalizedPath} from "@the-property-pillar/contracts";
import {Skeleton} from "./loading-skeleton";
import {DashboardContentSkeleton,ContentCardSkeletons,DetailContentSkeleton,FinanceContentSkeleton,FormContentSkeleton,ProfileContentSkeleton,type CardSkeletonKind} from "./content-skeleton";
import {LocationTitle} from "@/features/location/location-title";
import {useListingSearch} from "@/features/marketplace/use-listing-search";
import css from "./page-skeleton.module.css";
const kinds:Record<string,CardSkeletonKind>={properties:"property",dealers:"dealer",builders:"dealer",professionals:"professional",workers:"worker",materials:"material",jobs:"job",projects:"project",articles:"article"};
export function PageContentSkeleton({href,title,navigation=false}:{href?:string;title?:string;navigation?:boolean}){
 const pathname=usePathname(),search=useListingSearch(),url=new URL(href??pathname+"?"+search,"https://skeleton.invalid");
 const [kind,item]=unlocalizedPath(url.pathname).split("/").filter(Boolean);
 const form=kind==="admin"&&item==="login"||["post-property","login","register","contact","support","search"].includes(kind)||["new","post","apply","request-quote"].includes(item);
 const profile=kind==="advertisers"||Boolean(item)&&["workers","professionals","dealers","builders"].includes(kind);
 const notification=kind==="notifications"||kind==="dashboard"&&item==="notifications";
 const confirmation=kind==="jobs"&&item==="application-thank-you";
 const detail=Boolean(item)&&!["recommended","suppliers","application-thank-you"].includes(item);
 return <main className={"market-width "+css.page} data-page-skeleton={profile?"profile":form?"form":detail?"detail":kind||"home"} data-market-navigation-loading={navigation||undefined} aria-busy="true">
  {form?<FormContentSkeleton compact={["login","register"].includes(kind)}/>:profile?<ProfileContentSkeleton/>:kind==="finance-services"?<FinanceContentSkeleton/>:notification?<><Skeleton className={css.title}/><div className={css.notifications}>{Array.from({length:5},(_,i)=><div key={i}><Skeleton/><Skeleton/><Skeleton/></div>)}</div></>:confirmation?<div className={css.confirmation}><Skeleton/><Skeleton className={css.title}/><Skeleton/><Skeleton/></div>:kind==="dashboard"?<DashboardContentSkeleton view={item||"overview"} selected={url.searchParams.has("service")}/>:detail?<DetailContentSkeleton kind={kind==="materials"?"material":kind==="jobs"?"job":kind==="articles"?"article":"property"}/>:kind==="notifications"?<><Skeleton className={css.title}/><div className={css.notifications}>{Array.from({length:5},(_,i)=><div key={i}><Skeleton/><Skeleton/><Skeleton/></div>)}</div></>:!kind?<><div className={css.homeHero}><Skeleton className={css.title}/><Skeleton/><Skeleton/></div><div className={css.shortcuts}>{Array.from({length:6},(_,i)=><Skeleton key={i}/>)}</div><Skeleton className={css.title}/><ContentCardSkeletons kind="property" layout="rail" count={4}/></>:kinds[kind]?<>
   <header className={css.heading}>{title?<h1><LocationTitle title={title} query={url.searchParams.toString()}/></h1>:<Skeleton className={css.title}/>}<Skeleton className={css.search}/></header>
   <div className={css.layout}>{kind!=="articles"&&!["suppliers","recommended"].includes(item)&&<aside className={css.filters}><Skeleton className={css.title}/>{Array.from({length:7},(_,i)=><div key={i}><Skeleton/><Skeleton/></div>)}</aside>}<div className={css.results}><div className={css.toolbar}><Skeleton/><Skeleton/></div><ContentCardSkeletons kind={item==="suppliers"?"supplier":kinds[kind]} layout={url.searchParams.get("view")==="list"?"list":url.searchParams.get("view")==="grid"?"grid":"auto"}/></div></div>
  </>:<FormContentSkeleton/>}
 </main>;
}
