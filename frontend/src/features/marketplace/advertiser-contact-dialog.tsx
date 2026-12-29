"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import {useEffect,useId,useRef,useState} from "react";
import Image from "next/image";
import Link from "next/link";
import {ArrowUpRight,BadgeCheck,Check,ChevronLeft,ChevronRight,House,LoaderCircle,Mail,MessageSquare,Phone,Send,X} from "lucide-react";
import {propertyGalleryUrls,isUploadedVideoUrl,propertyFieldApplies} from "@the-property-pillar/contracts";
import {apiRequest} from "@/lib/api/client";
import {imageSource} from "@/lib/image-source";
import {compactPropertyPrice} from "./listing-price";
import {SavePropertyHeart} from "./property-shortlist";
import css from "./advertiser-contact-dialog.module.css";

type ContactFeedback={callOutcome?:string;purpose?:string};
export type ContactDisclosure={phone?:string;whatsapp?:string;inquiryId?:string;contactFeedback?:ContactFeedback;advertiser?:{id:string;name:string;agencyName?:string;role:string;logoUrl?:string|null;verified?:boolean;email?:string};listing?:{id:string;title:string;postedAt?:string;[key:string]:unknown}};
type Similar={id:string;title:string;data:Record<string,unknown>};
const text=(value:unknown)=>typeof value==="string"||typeof value==="number"?String(value):"";

function SimilarPropertyCard({item,locale}:{item:Similar;locale:string}){
  const [failed,setFailed]=useState(false);
  const source=propertyGalleryUrls(item.data).find(url=>!isUploadedVideoUrl(url));
  const photo=failed?"/images/property-placeholder.svg":imageSource(source)||"/images/property-placeholder.svg";
  const href=`${localePrefix(locale)}/properties/${encodeURIComponent(item.id)}`,price=compactPropertyPrice(item,locale);
  const poster=item.data.postedBy as {name?:string}|undefined;
  const date=typeof item.data.postedAt==="string"?new Date(item.data.postedAt):undefined;
  return <article><div className={css.photo}><Link href={href} tabIndex={-1} aria-hidden="true"><Image src={photo} fill sizes="230px" alt="" unoptimized onError={()=>setFailed(true)}/></Link><SavePropertyHeart id={item.id} title={item.title} className={css.heart}/>{poster?.name&&<span className={css.postedBy}>{poster.name}{date&&Number.isFinite(date.getTime())&&<time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(date)}</time>}</span>}</div><div>{price&&<strong>{price}{propertyFieldApplies("bedrooms",item.data)&&typeof item.data.bedrooms==="number"&&item.data.bedrooms>0?` · ${item.data.bedrooms} BHK`:""}</strong>}<h4><Link href={href}>{item.title}</Link></h4><p>{[item.data.locality,item.data.city].map(text).filter(Boolean).join(", ")}</p></div><Link className={css.enquire} href={href+"?enquire="+encodeURIComponent(item.id)}>Enquire now<ArrowUpRight size={14}/></Link></article>;
}

export function AdvertiserContactDialog({id,locale,channel="phone",details,loading,error,onRetry,onClose,onFeedback,onEnquire}:{id:string;locale:string;channel?:"phone"|"whatsapp";details?:ContactDisclosure;loading:boolean;error:string;onRetry:()=>void;onClose:()=>void;onFeedback:(feedback:ContactFeedback)=>void;onEnquire?:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),rail=useRef<HTMLDivElement>(null),label=useId();
  const [similar,setSimilar]=useState<Similar[]>(),[similarError,setSimilarError]=useState(false),[version,retry]=useState(0);
  const [feedback,setFeedback]=useState<{callOutcome?:string;purpose?:string}>(details?.contactFeedback??{}),[saving,setSaving]=useState(false),[feedbackError,setFeedbackError]=useState("");
  useEffect(()=>{ref.current?.showModal();},[]);
  useEffect(()=>{setFeedback(details?.contactFeedback??{});},[details?.contactFeedback]);
  useEffect(()=>{
    if (details?.advertiser?.role === "PROFESSIONAL") return;
    const abort=new AbortController();setSimilarError(false);
    apiRequest<{items:Similar[]}>("/public/properties/search?"+new URLSearchParams({relatedTo:id,limit:"6"}),{signal:abort.signal}).then(result=>{if(!abort.signal.aborted)setSimilar((result.items??[]).filter(item=>item.id!==id));}).catch(()=>{if(!abort.signal.aborted)setSimilarError(true);});
    return()=>abort.abort();
  },[id,version,details?.advertiser?.role]);
  async function saveFeedback(key:"callOutcome"|"purpose",value:string){
    if(!details?.inquiryId||saving)return;
    setSaving(true);setFeedbackError("");
    try{await apiRequest("/public/contact-reveals/inquiries/"+encodeURIComponent(details.inquiryId)+"/feedback",{method:"POST",body:{[key]:value}});const next={...feedback,[key]:value};setFeedback(next);onFeedback(next);}
    catch(cause){setFeedbackError(cause instanceof Error?cause.message:"Could not save your response. Please try again.");}
    finally{setSaving(false);}
  }
  const advertiser=details?.advertiser,listing=details?.listing;
  const logo=imageSource(advertiser?.logoUrl),role=advertiser?.role==="PROFESSIONAL"?"Professional":advertiser?.role==="BUILDER"?"Builder":advertiser?.role==="DEALER"?"Dealer":"Property owner";
  const price=listing?compactPropertyPrice({data:listing},locale):"";
  const date=listing?.postedAt?new Date(listing.postedAt):undefined;
  function move(direction:number){const element=rail.current;if(element)element.scrollBy({left:direction*(getComputedStyle(element).direction==="rtl"?-1:1)*element.clientWidth*.8,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});}
  return <dialog ref={ref} className={css.dialog} aria-labelledby={label} onClose={onClose} onCancel={onClose} onClick={event=>{if(event.target===event.currentTarget)ref.current?.close();}}>
    <div className={css.panel}>
      <header className={css.heading}><div><h2 id={label}>{channel==="whatsapp"?"Advertiser WhatsApp contact":"Advertiser contact details"}</h2><p>{channel==="whatsapp"?"Use the linked WhatsApp number to message this advertiser.":"You requested to view this advertiser’s details."}</p></div><button type="button" autoFocus className={css.close} aria-label="Close advertiser details" onClick={()=>ref.current?.close()}><X size={22}/></button></header>
      {loading?<div className={css.loading} role="status"><LoaderCircle className={css.spinner} size={25}/>Loading advertiser details…</div>:error?<div className={css.error} role="alert">{error}<button type="button" onClick={onRetry}>Try again</button></div>:details&&<>
        <div className={css.details}>
          <section className={css.contact} aria-label="Advertiser details"><small className={css.overline}>Posted by {role.toLowerCase()}</small>
            <div className={css.identity}><span className={css.avatar}>{logo?<Image src={logo} width={48} height={48} alt="" unoptimized onError={event=>{event.currentTarget.style.display="none";}}/>:<House size={24}/>}</span><div><strong>{advertiser?.name||"Listing contact"}{advertiser?.verified&&<BadgeCheck size={16} className={css.verified} aria-label="Verified advertiser"/>}</strong>{advertiser?.agencyName&&advertiser.agencyName!==advertiser.name&&<span>{advertiser.agencyName}</span>}</div></div>
            <div className={css.channels}>{channel==="phone"&&details.phone&&<a href={"tel:"+details.phone}><Phone size={18}/><bdi>{details.phone}</bdi></a>}{channel==="phone"&&advertiser?.email&&<a href={"mailto:"+advertiser.email}><Mail size={18}/>{advertiser.email}</a>}{details.whatsapp&&<a href={"https://wa.me/"+details.whatsapp.replace(/\D/g,"")} target="_blank" rel="noopener noreferrer"><MessageSquare size={18}/>{channel==="whatsapp"?<><bdi>{details.whatsapp}</bdi> · Open WhatsApp</>:"WhatsApp"}</a>}</div>
            {advertiser?.id&&<Link className={css.profile} href={`${localePrefix(locale)}/advertisers/${encodeURIComponent(advertiser.id)}`}>Explore {role.toLowerCase()}<ArrowUpRight size={15}/></Link>}
            {onEnquire&&<button type="button" className={css.sendEnquiry} aria-haspopup="dialog" onClick={onEnquire}><Send size={16} aria-hidden="true"/>Send enquiry</button>}
            {channel==="phone"&&details.inquiryId&&<div className={css.feedback} aria-busy={saving}>
              <fieldset disabled={saving}><legend><MessageSquare size={15}/>Was your call helpful?</legend><div>{[["YES","Yes"],["NO","No"],["NO_ANSWER","Didn’t pick up"]].map(([value,title])=><button key={value} type="button" aria-pressed={feedback.callOutcome===value} onClick={()=>void saveFeedback("callOutcome",value)}>{feedback.callOutcome===value&&<Check size={12}/>} {title}</button>)}</div></fieldset>
              {listing?.listingIntent!=="RENT"&&listing?.listingIntent!=="LEASE"&&<fieldset disabled={saving}><legend>Your reason to buy</legend><div>{[["INVESTMENT","Investment"],["SELF_USE","Self use"]].map(([value,title])=><button key={value} type="button" aria-pressed={feedback.purpose===value} onClick={()=>void saveFeedback("purpose",value)}>{title}</button>)}</div></fieldset>}
              {saving?<small role="status">Saving response…</small>:feedback.callOutcome||feedback.purpose?<small role="status">Response saved</small>:null}{feedbackError&&<small className={css.feedbackError} role="alert">{feedbackError}</small>}
            </div>}
          </section>
          {listing&&<section className={css.property} aria-label="Requested property">{date&&Number.isFinite(date.getTime())&&<small className={css.overline}>Posted on <time dateTime={date.toISOString()}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(date)}</time></small>}<h3><Link href={`${localePrefix(locale)}/properties/${encodeURIComponent(listing.id)}`}>{listing.title}</Link></h3>{price&&<strong className={css.price}>{price}</strong>}<p>{[listing.locality,listing.city].map(text).filter(Boolean).join(", ")}</p><div className={css.facts}>{typeof listing.areaValue==="number"&&<span>{new Intl.NumberFormat(locale,{maximumFractionDigits:0}).format(listing.areaValue)} {text(listing.areaUnit).toLowerCase()}</span>}{propertyFieldApplies("bedrooms",listing)&&typeof listing.bedrooms==="number"&&listing.bedrooms>0&&<span>{listing.bedrooms} bedrooms</span>}</div><small>Your name and mobile number have been shared with this advertiser.</small></section>}
        </div>
      </>}
      {advertiser?.role!=="PROFESSIONAL"&&(similar?.length||!similar&&!similarError||similarError)?<section className={css.similar} aria-label="Similar properties"><header><h3>Similar properties</h3>{Boolean(similar?.length)&&<div><button type="button" aria-label="Previous similar properties" onClick={()=>move(-1)}><ChevronLeft size={18}/></button><button type="button" aria-label="Next similar properties" onClick={()=>move(1)}><ChevronRight size={18}/></button></div>}</header>
        {similarError?<p>Could not load similar properties. <button type="button" onClick={()=>retry(v=>v+1)}>Retry</button></p>:!similar?<p role="status">Finding similar properties…</p>:<div className={css.rail} ref={rail}>{similar.map(item=><SimilarPropertyCard key={item.id} item={item} locale={locale}/>)}</div>}
      </section>:null}
    </div>
  </dialog>;
}
