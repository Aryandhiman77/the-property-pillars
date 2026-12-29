import {Skeleton} from "./loading-skeleton";
import type {CSSProperties} from "react";
import css from "./content-skeleton.module.css";
export type CardSkeletonKind="property"|"dealer"|"professional"|"worker"|"material"|"job"|"project"|"supplier"|"article"|"catalogue"|"service";
export type SkeletonLayout="grid"|"list"|"rail"|"auto";
export function SkeletonLines({count=3}:{count?:number}){
 return <div className={css.lines}>{Array.from({length:count},(_,i)=><Skeleton key={i} className={i===count-1?css.short:undefined}/>)}</div>;
}
export function ContentCardSkeleton({kind="property"}:{kind?:CardSkeletonKind}){
 const person=["dealer","professional","supplier"].includes(kind),photo=!["worker","job","service"].includes(kind);
 return <article className={css.card} data-skeleton-kind={kind} aria-hidden="true">
  {photo&&<Skeleton className={css.photo}/>}
  <div className={css.body}>
   {kind==="worker"?<div className={css.identity}><Skeleton className={css.avatar}/><SkeletonLines count={2}/><Skeleton className={css.badge}/></div>:person?<div className={css.identity}><Skeleton className={css.avatar}/><SkeletonLines count={2}/></div>:<><Skeleton className={css.badge}/><Skeleton className={css.title}/><Skeleton className={css.short}/></>}
   {kind!=="catalogue"&&<SkeletonLines count={kind==="article"?2:3}/>}
   {["job","worker","material","property","project"].includes(kind)&&<Skeleton className={css.price}/>}
   {kind!=="article"&&<div className={css.tags}><Skeleton/><Skeleton/></div>}
  </div>
  {kind!=="article"&&<footer className={css.actions}><Skeleton/>{["supplier","professional","worker"].includes(kind)&&<Skeleton/>}</footer>}
 </article>;
}
export function ContentCardSkeletons({kind="property",count=6,layout="grid",label="Loading content",className="",columns}:{kind?:CardSkeletonKind;count?:number;layout?:SkeletonLayout;label?:string;className?:string;columns?:number}){
 return <div role="status" aria-busy="true" className={css.cards+" "+className} style={columns?{"--skeleton-columns":columns} as CSSProperties:undefined} data-skeleton-cards={kind} data-layout={layout}><span className={css.hidden}>{label}</span>{Array.from({length:count},(_,i)=><ContentCardSkeleton key={i} kind={kind}/>)}</div>;
}
export function CategorySkeletons({count=6,pills=false}:{count?:number;pills?:boolean}){
 return <div className={pills?css.pills:css.categories} role="status" aria-busy="true" data-skeleton-categories><span className={css.hidden}>Loading categories</span>{Array.from({length:count},(_,i)=><div key={i} aria-hidden="true"><Skeleton/><Skeleton/></div>)}</div>;
}
export function DetailContentSkeleton({kind="property"}:{kind?:"property"|"material"|"job"|"article"}){
 return <div className={css.detail} data-skeleton-detail={kind} aria-busy="true" role="status"><span className={css.hidden}>Loading details</span>
  {kind==="job"?<><Skeleton className={css.pageTitle}/><Skeleton className={css.facts}/><div className={css.columns}><div><SkeletonLines count={5}/><Skeleton className={css.title}/><SkeletonLines count={6}/></div><aside className={css.panel}><Skeleton className={css.title}/><SkeletonLines/><Skeleton className={css.button}/></aside></div></>
   :kind==="article"?<><Skeleton className={css.pageTitle}/><Skeleton className={css.short}/><Skeleton className={css.articleHero}/><div className={css.columns}><SkeletonLines count={10}/><aside><ContentCardSkeleton kind="article"/></aside></div></>
   :<><div className={kind==="material"?css.materialHero:css.columns}><Skeleton className={css.gallery}/><div className={css.summary}><Skeleton className={css.badge}/><Skeleton className={css.pageTitle}/><SkeletonLines/><Skeleton className={css.facts}/><Skeleton className={css.button}/></div>{kind==="material"&&<aside className={css.panel}><div className={css.identity}><Skeleton className={css.avatar}/><SkeletonLines count={2}/></div><SkeletonLines/><Skeleton className={css.button}/></aside>}</div><div className={css.columns}><div className={css.panel}><Skeleton className={css.title}/><SkeletonLines count={5}/></div><div className={css.panel}><Skeleton className={css.title}/><SkeletonLines count={5}/></div></div><ContentCardSkeletons kind={kind==="material"?"material":"property"} count={3} layout="rail"/></>}
 </div>;
}
export function ProfileContentSkeleton(){
 return <div className={css.detail} data-skeleton-profile aria-busy="true" role="status"><span className={css.hidden}>Loading profile</span><div className={css.profileBanner}><Skeleton/><div className={css.profileIdentity}><Skeleton className={css.largeAvatar}/><SkeletonLines/></div></div><Skeleton className={css.facts}/><div className={css.columns}><div className={css.panel}><Skeleton className={css.title}/><SkeletonLines count={5}/><ContentCardSkeletons kind="catalogue" count={4}/></div><aside className={css.panel}><Skeleton className={css.title}/><SkeletonLines/><Skeleton className={css.button}/><SkeletonLines/></aside></div></div>;
}
export function FormContentSkeleton({compact=false}:{compact?:boolean}){
 return <div className={css.form} data-compact={compact||undefined} data-skeleton-form aria-busy="true" role="status"><span className={css.hidden}>Loading form</span><Skeleton className={css.pageTitle}/><Skeleton className={css.short}/><div className={css.formFields}>{Array.from({length:compact?4:8},(_,i)=><div key={i}><Skeleton className={css.short}/><Skeleton className={css.input}/></div>)}</div><Skeleton className={css.button}/></div>;
}
export function FinanceContentSkeleton(){
 return <div className={css.detail} data-skeleton-finance aria-busy="true" role="status"><span className={css.hidden}>Loading home loans</span><div className={css.financeHero}><Skeleton className={css.pageTitle}/><SkeletonLines/><Skeleton className={css.button}/></div><div className={css.columns}><div className={css.panel}>{[1,2,3].map(i=><div key={i} className={css.sliderField}><Skeleton className={css.short}/><Skeleton className={css.input}/><Skeleton/><div className={css.tags}><Skeleton/><Skeleton/><Skeleton/></div></div>)}</div><aside className={css.panel}><Skeleton className={css.price}/><Skeleton className={css.facts}/><SkeletonLines count={4}/><Skeleton className={css.button}/></aside></div></div>;
}
export function RecordListSkeleton({label="Loading records",count=4}:{label?:string;count?:number}){
 return <div className={css.records} role="status" aria-busy="true" data-skeleton-records><span className={css.hidden}>{label}</span>{Array.from({length:count},(_,i)=><div key={i} aria-hidden="true"><SkeletonLines count={2}/><Skeleton/><SkeletonLines count={2}/><Skeleton/></div>)}</div>;
}
export function ServiceContentSkeleton(){
 return <div className={css.detail} role="status" aria-busy="true" data-skeleton-service><span className={css.hidden}>Loading service request</span><Skeleton className={css.pageTitle}/><Skeleton className={css.facts}/><div className={css.columns}><div className={css.panel}><Skeleton className={css.title}/><div className={css.identity}><Skeleton className={css.avatar}/><SkeletonLines count={2}/></div><Skeleton className={css.gallery}/><SkeletonLines/></div><aside className={css.panel}><Skeleton className={css.title}/>{[1,2,3,4,5].map(i=><div className={css.identity} key={i}><Skeleton className={css.step}/><SkeletonLines count={2}/></div>)}</aside></div></div>;
}
export function DashboardContentSkeleton({view="overview",selected=false}:{view?:string;selected?:boolean}){
 if(["profile","portfolio"].includes(view))return <FormContentSkeleton/>;
 if(view==="skilled-services")return selected?<ServiceContentSkeleton/>:<ContentCardSkeletons kind="service" count={3}/>;
 if(view==="overview")return <div className={css.detail}><Skeleton className={css.pageTitle}/><Skeleton className={css.facts}/><div className={css.metrics}>{[1,2,3,4].map(i=><Skeleton key={i}/>)}</div><div className={css.columns}><div className={css.panel}><Skeleton className={css.title}/><SkeletonLines count={5}/></div><div className={css.panel}><Skeleton className={css.title}/><SkeletonLines count={5}/></div></div></div>;
 return <div className={css.detail}><Skeleton className={css.pageTitle}/><Skeleton className={css.facts}/><RecordListSkeleton/></div>;
}
