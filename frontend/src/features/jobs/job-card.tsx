"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {usePathname,useRouter} from "next/navigation";
import {Bookmark} from "lucide-react";
import {canApplyForJobs,localePrefix} from "@the-property-pillar/contracts";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {loginHref} from "@/features/auth/login-return";
import {apiRequest} from "@/lib/api/client";
import type {Listing} from "@/features/marketplace/directory";
import {countryName} from "@/config/listing-geography";
import toast from "react-hot-toast";
import styles from "./jobs.module.css";

export const jobText=(value:unknown)=>typeof value==="string"?value.trim():"";
export function jobFacts(item:Listing,locale:string) {
  const data=item.data,currency=/^[A-Z]{3}$/.test(jobText(data.currency))?jobText(data.currency):"INR";
  const amount=(value:unknown)=>typeof value==="number"&&Number.isFinite(value)?new Intl.NumberFormat(locale==="en"&&currency==="INR"?"en-IN":locale,{style:"currency",currency,maximumFractionDigits:0}).format(value):"";
  const employment:Record<string,string>={FULL_TIME:"Full-time",PART_TIME:"Part-time",CONTRACT:"Contract",INTERNSHIP:"Internship"};
  const mode:Record<string,string>={ON_SITE:"On-site",REMOTE:"Remote",HYBRID:"Hybrid"};
  return {employer:jobText(data.employerName),location:[...new Set([jobText(data.city),countryName(data.countryCode)].filter(Boolean))].join(", "),
    salary:[...new Set([amount(data.salaryMin),amount(data.salaryMax)].filter(Boolean))].join(" – ")||"Not disclosed",
    employment:employment[jobText(data.employmentType)]||jobText(data.jobType),mode:mode[jobText(data.workMode)]||"",
    experience:typeof data.experienceYears==="number"?(data.experienceYears===0?"Fresher":`${data.experienceYears} ${data.experienceYears===1?"year":"years"}`):"Not specified"};
}
export function JobBookmark({id,locale}:{id:string;locale:string}) {
  const session=useMarketplaceAuth()?.session,router=useRouter(),pathname=usePathname();
  const [saved,setSaved]=useState(false),[busy,setBusy]=useState(false);
  useEffect(()=>{setSaved(false);if(!canApplyForJobs(session?.role))return;const abort=new AbortController();
    apiRequest<{saved:boolean}>("/profiles/saved-jobs/"+encodeURIComponent(id),{signal:abort.signal}).then(result=>{if(!abort.signal.aborted)setSaved(result.saved);}).catch(()=>{});return()=>abort.abort();},[id,session]);
  if(session?.role==="BLUE_COLLAR_WORKER")return null;
  return <button type="button" className={styles.bookmark} aria-label={saved?"Remove saved job":"Save job"} aria-pressed={saved} disabled={busy} onClick={async()=>{
    if(!session){router.push(loginHref(locale,pathname+window.location.search));return;}
    if(!canApplyForJobs(session.role))return;setBusy(true);
    try{const result=await apiRequest<{saved:boolean}>("/profiles/saved-jobs/"+encodeURIComponent(id),{method:saved?"DELETE":"PUT"});setSaved(result.saved);toast.success(result.saved?"Job saved.":"Job removed from saved jobs.");}
    catch(error){toast.error(error instanceof Error?error.message:"Could not save this job.");}finally{setBusy(false);}
  }}><Bookmark size={19} fill={saved?"currentColor":"none"}/></button>;
}
export function JobCard({item,locale,listView=false,draft=false}:{item:Listing;locale:string;listView?:boolean;draft?:boolean}) {
  const facts=jobFacts(item,locale),href=draft?"#":`${localePrefix(locale)}/jobs/${encodeURIComponent(item.id)}`;
  return <article className={styles.card} data-directory="jobs" data-listing-id={item.id} data-view={listView?"list":"grid"}>
    <header className={styles.identity}><div><h2><Link href={href}>{item.title}</Link></h2>{facts.employer&&<strong className={styles.employer}>{facts.employer}</strong>}{facts.location&&<p>{facts.location}</p>}</div>{!draft&&<JobBookmark id={item.id} locale={locale}/>}</header>
    <div className={styles.salary}><small>Salary range</small><strong>{facts.salary}</strong><span>Experience: <b>{facts.experience}</b></span></div>
    <div className={styles.tags}>{facts.employment&&<span>{facts.employment}</span>}{facts.mode&&<span>{facts.mode}</span>}<small>Experience: <b>{facts.experience}</b></small></div>
    {item.description&&<p className={styles.description}>{item.description}</p>}
    <footer className={styles.cardFooter}><Link href={href} className={styles.button}>View job</Link></footer>
  </article>;
}
