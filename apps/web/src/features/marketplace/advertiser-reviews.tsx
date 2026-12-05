"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import Image from "next/image";
import Pagination from "@mui/material/Pagination";
import {BadgeCheck,LoaderCircle,Star} from "lucide-react";
import {leadVisitorLabels} from "@the-property-pillar/contracts";
import {apiRequest} from "@/lib/api/client";
import {imageSource} from "@/lib/image-source";
import {useSession} from "@/features/auth/use-session";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {useMobilePrompt} from "@/features/auth/mobile-auth";
import {userRoles,type RegisterRole} from "@/features/auth/types";
import css from "./advertiser-reviews.module.css";

type Review={id:string;stars:number;title?:string;body:string;createdAt:string;reviewer:{fullName:string;profileLogoUrl:string|null}};
type Reviews={rating:number|null;reviewCount:number;distribution?:Record<string,number>;items:Review[];page:number;pageSize:number;eligibility:{allowed:boolean;reason:string;inquiryId?:string};mine:{id:string;stars:number;title?:string;body:string}|null};
const signupRoles=userRoles.filter((role):role is RegisterRole=>role!=="ADMIN").map(role=>({role,label:leadVisitorLabels[role]}));
function RatingStars({value}:{value:number}){
  return <span className={css.readOnlyStars} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>{[1,2,3,4,5].map(star=><span className={css.starSlot} key={star}><Star size={22}/><span style={{width:`${Math.min(1,Math.max(0,value-star+1))*100}%`}}><Star size={22} fill="currentColor"/></span></span>)}</span>;
}
export function AdvertiserReviews({id,locale}:{id:string;locale:string}){
  const fallbackAuth=useSession();
  const {session,state,refresh}=useMarketplaceAuth()??fallbackAuth;
  const mobile=useMobilePrompt();
  const formId=useId();
  const submitting=useRef(false),draft=useRef(false);
  const [data,setData]=useState<Reviews>(),[page,setPage]=useState(1),[version,reload]=useState(0),[stars,setStars]=useState(0),[body,setBody]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
  const [name,setName]=useState(""),[title,setTitle]=useState(""),[hovered,setHovered]=useState(0),[fieldErrors,setFieldErrors]=useState<Record<string,string>>({});
  const path="/public/listing-profiles/"+encodeURIComponent(id)+"/reviews";
  useEffect(()=>{const abort=new AbortController();setError("");apiRequest<Reviews>(path+"?page="+page,{signal:abort.signal}).then(result=>{if(!abort.signal.aborted)setData(result);}).catch(e=>{if(!abort.signal.aborted)setError(e.message);});return()=>abort.abort();},[path,page,version,state]);
  const mine=data?.mine;
  useEffect(()=>{if(!draft.current){setStars(mine?.stars??0);setTitle(mine?.title??"");setBody(mine?.body??"");}},[mine?.id,mine?.stars,mine?.title,mine?.body]);
  useEffect(()=>{if(session?.name)setName(session.name);},[session?.name]);
  async function submit(event:FormEvent){
    event.preventDefault();setError("");setSuccess("");
    if(submitting.current)return;
    const invalid:Record<string,string>={};
    if(!stars)invalid.rating="Choose a rating from 1 to 5 stars.";
    if(name.trim().length<2)invalid.name="Enter your name.";
    if(title.trim().length<3)invalid.title="Write a review title of at least 3 characters.";
    if(body.trim().length<10)invalid.body="Write at least 10 characters about your experience.";
    setFieldErrors(invalid);
    if(Object.keys(invalid).length){const form=event.currentTarget as HTMLFormElement;requestAnimationFrame(()=>{const first=form.querySelector<HTMLElement>('[aria-invalid="true"]');(first?.matches("fieldset")?first.querySelector<HTMLButtonElement>("button"):first)?.focus();first?.scrollIntoView({block:"nearest",behavior:"smooth"});});return;}
    submitting.current=true;setBusy(true);
    try{
      if(!session){
        if(!await mobile.verify({mode:"sign-in",identity:{fullName:name.trim()},roles:signupRoles}))return;
        await refresh();
      }
      const latest=await apiRequest<Reviews>(path+"?page="+page);
      setData(latest);
      if(!latest.eligibility.allowed||!latest.eligibility.inquiryId){setError(latest.eligibility.reason);return;}
      await apiRequest(path,{method:"POST",body:{inquiryId:latest.eligibility.inquiryId,stars,title:title.trim(),body:body.trim()}});
      draft.current=false;setSuccess("Your review has been saved.");setPage(1);reload(value=>value+1);
    }catch(e){setError(e instanceof Error?e.message:"Could not save your review.");}
    finally{submitting.current=false;setBusy(false);}
  }
  const fieldError=(field:string)=>fieldErrors[field]&&<small id={formId+"-"+field} className={css.fieldError} role="alert">{fieldErrors[field]}</small>;
  const clearField=(field:string)=>setFieldErrors(current=>({...current,[field]:""}));
  return <section id="advertiser-reviews" className={css.section} aria-labelledby={formId+"-heading"} aria-busy={busy}>
    <header className={css.heading}><h2 id={formId+"-heading"}>Customer Ratings &amp; Reviews</h2></header>
    <div className={css.overview} aria-label="Rating overview" aria-busy={!data}>
      <div className={css.summary}><strong>{data?.rating?.toFixed(1)??"—"}</strong><RatingStars value={data?.rating??0}/><span>{data?`Based on ${data.reviewCount} ${data.reviewCount===1?"review":"reviews"}`:"Loading ratings…"}</span></div>
      <div className={css.distribution}>{[5,4,3,2,1].map(value=>{const count=data?.distribution?.[value]??0,percent=data?.reviewCount?Math.round(count/data.reviewCount*100):0;return <div className={css.barRow} key={value}><span>{value}<Star size={12} fill="currentColor" aria-hidden="true"/></span><div className={css.track} role="progressbar" aria-label={`${value} star reviews`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${count} reviews, ${percent}%`}><span style={{width:`${percent}%`}}/></div><span>{percent}%</span></div>;})}</div>
    </div>
    <form onSubmit={submit} className={css.form} noValidate>
      <h3>{mine?"Update your review":"Write a Review"}</h3>
      <fieldset disabled={busy} aria-invalid={Boolean(fieldErrors.rating)} aria-describedby={fieldErrors.rating?formId+"-rating":undefined}><legend>Your rating <span className={css.required}>*</span></legend><div className={css.stars} onMouseLeave={()=>setHovered(0)}>{[1,2,3,4,5].map(value=><button key={value} type="button" aria-label={`${value} ${value===1?"star":"stars"}`} aria-pressed={stars===value} data-active={value<=(hovered||stars)} onMouseEnter={()=>setHovered(value)} onFocus={()=>setHovered(value)} onBlur={()=>setHovered(0)} onClick={()=>{draft.current=true;setStars(value);setFieldErrors(current=>({...current,rating:""}));}}><Star size={30} fill="currentColor"/></button>)}</div>{fieldError("rating")}</fieldset>
      <div className={css.formRow}>
        <label><span>Your name <span className={css.required}>*</span></span><input required autoComplete="name" maxLength={120} value={name} readOnly={Boolean(session)} disabled={busy} placeholder="e.g. Rahul Sharma" aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name?formId+"-name":undefined} onChange={event=>{setName(event.target.value);clearField("name");}}/>{fieldError("name")}<small className={css.nameHint}>Your account name appears with your review.</small></label>
        <label><span>Review title <span className={css.required}>*</span></span><input required minLength={3} maxLength={160} value={title} disabled={busy} placeholder="e.g. Great experience and service!" aria-invalid={Boolean(fieldErrors.title)} aria-describedby={fieldErrors.title?formId+"-title":undefined} onChange={event=>{draft.current=true;setTitle(event.target.value);clearField("title");}}/>{fieldError("title")}</label>
      </div>
      <label><span>Your review <span className={css.required}>*</span></span><textarea required minLength={10} maxLength={2000} rows={3} value={body} disabled={busy} placeholder="Share details of your experience…" aria-invalid={Boolean(fieldErrors.body)} aria-describedby={fieldErrors.body?formId+"-body":undefined} onChange={event=>{draft.current=true;setBody(event.target.value);clearField("body");}}/>{fieldError("body")}</label>
      {session&&data&&!data.eligibility.allowed&&<p className={css.notice}>{data.eligibility.reason}</p>}
      <button type="submit" className={css.submit} disabled={busy||state==="loading"||!data}>{busy&&<LoaderCircle size={17} className={css.spinner}/>} {busy?"Please wait…":mine?"Update review":"Submit Review"}</button>
    </form>
    {error&&<p role="alert" className={css.error}>{error} {!data&&<button type="button" onClick={()=>reload(v=>v+1)}>Retry</button>}</p>}{success&&<p role="status" className={css.success}>{success}</p>}
    {!data&&!error?<p role="status">Loading reviews…</p>:data?.items.length?<ul className={css.list}>{data.items.map(review=>{const logo=imageSource(review.reviewer.profileLogoUrl);return <li key={review.id}><header><div className={css.reviewer}><span className={css.avatar}>{review.reviewer.fullName.slice(0,1)}{logo&&<Image src={logo} width={40} height={40} alt="" unoptimized onError={e=>{e.currentTarget.style.display="none";}}/>}</span><strong>{review.reviewer.fullName}</strong><span className={css.completed}><BadgeCheck size={13}/>Completed inquiry</span></div><time dateTime={review.createdAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(new Date(review.createdAt))}</time></header><div className={css.score}><RatingStars value={review.stars}/></div>{review.title&&<h4>{review.title}</h4>}<p>{review.body}</p></li>;})}</ul>:data&&<p>No reviews yet.</p>}
    {data&&data.reviewCount>data.pageSize&&<Pagination count={Math.ceil(data.reviewCount/data.pageSize)} page={page} onChange={(_,value)=>setPage(value)} aria-label="Review pages"/>}
    {mobile.dialog}
  </section>;
}
