"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {FormContentSkeleton} from "@/components/ui/content-skeleton";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {canApplyForJobs,localePrefix,normalizeContactPhone} from "@the-property-pillar/contracts";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {loginHref} from "@/features/auth/login-return";
import {apiRequest,ApiClientError} from "@/lib/api/client";
import {ResumeUpload,isResumePath} from "@/features/marketplace/resume-upload";
import {useListingQuery} from "@/features/marketplace/use-listing-query";
import type {Listing} from "@/features/marketplace/directory";
import styles from "./job-application.module.css";

export function JobApplication({locale,jobId}:{locale:string;jobId?:string}) {
 const auth=useMarketplaceAuth(),session=auth?.session,router=useRouter(),pathname=usePathname();
 const job=useListingQuery<Listing[]>(jobId?"/public/jobs?"+new URLSearchParams({item:jobId,limit:"1"}):null);
 const listing=job.data?.[0],allowed=canApplyForJobs(session?.role);
 const [values,setValues]=useState({fullName:"",email:"",phone:"",resumeUrl:""});
 const [uploading,setUploading]=useState(false),[busy,setBusy]=useState(false),[errors,setErrors]=useState<Record<string,string>>({}),[error,setError]=useState("");
 const submitting=useRef(false);
 useEffect(()=>{
  if(!session)return;
  const controller=new AbortController();
  setValues(current=>({...current,fullName:current.fullName||session.name}));
  void apiRequest<{fullName:string;email:string|null;phone:string|null}>("/account/profile",{signal:controller.signal}).then(profile=>{
   if(!controller.signal.aborted)setValues(current=>({...current,fullName:current.fullName||profile.fullName,email:current.email||profile.email||"",phone:current.phone||profile.phone||""}));
  }).catch(()=>{});
  return()=>controller.abort();
 },[session]);
 const update=(key:keyof typeof values,value:string)=>{setValues(current=>({...current,[key]:value}));setErrors(current=>({...current,[key]:""}));setError("");};
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(submitting.current||uploading||!listing||!jobId)return;
  if(!session){router.push(loginHref(locale,pathname+window.location.search));return;}
  if(!allowed)return;
  const invalid:Record<string,string>={},phone=normalizeContactPhone(values.phone);
  if(values.fullName.trim().length<2)invalid.fullName="Enter your full name.";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))invalid.email="Enter a valid email address.";
  if(!phone)invalid.phone="Enter a valid mobile number, including the country code.";
  if(!isResumePath(values.resumeUrl))invalid.resumeUrl="Upload your résumé.";
  setErrors(invalid);if(Object.keys(invalid).length){document.getElementById("job-application-"+Object.keys(invalid)[0])?.focus();return;}
  submitting.current=true;setBusy(true);setError("");
  try{
   await apiRequest("/workspace/jobApplications",{method:"POST",body:{title:"Application for "+listing.title,data:{jobId,fullName:values.fullName.trim(),email:values.email.trim(),phone,resumeUrl:values.resumeUrl,consentAccepted:true}}});
   router.replace(localePrefix(locale)+"/jobs/application-thank-you");
  }catch(failure){
   if(failure instanceof ApiClientError)setErrors(Object.fromEntries(Object.entries(failure.fieldErrors).map(([key,value])=>[key.replace(/^data\./,""),value])));
   setError(failure instanceof Error?failure.message:"Your application could not be submitted. Please retry.");
  }finally{submitting.current=false;setBusy(false);}
 }
 return <section className={styles.page} aria-labelledby="job-apply-title">
  <h1 id="job-apply-title">Apply for this job</h1>
  {!jobId?<p>Select a job first. <Link href={localePrefix(locale)+"/jobs"}>Browse jobs</Link></p>:job.error?<p role="alert">This job could not be loaded. Please try again.</p>:!job.data?<FormContentSkeleton compact/>:!listing?<p role="status">This job is no longer available.</p>:listing.data.acceptingApplications===false?<p role="status">Applications have closed for this job.</p>:session&&!allowed?<p role="status">Job applications are unavailable for skilled worker accounts.</p>:<>
   <p className={styles.jobTitle}>{listing.title}</p>
   {!session&&auth?.state!=="loading"&&<p><Link href={loginHref(locale,pathname+(typeof window==="undefined"?"":window.location.search))}>Sign in to upload your résumé and apply</Link></p>}
   <form onSubmit={submit} noValidate className={styles.form} aria-label="Job application">
    {([["fullName","Name","text","Your full name","name"],["email","Email","email","you@example.com","email"],["phone","Mobile number","tel","+91 98765 43210","tel"]] as const).map(([key,label,type,placeholder,autoComplete])=><label key={key} htmlFor={"job-application-"+key}><span className={styles.labelText}>{label} <span aria-hidden="true">*</span></span><input id={"job-application-"+key} name={key} type={type} autoComplete={autoComplete} required maxLength={key==="fullName"?120:key==="email"?254:25} placeholder={placeholder} value={values[key]} disabled={busy} onChange={event=>update(key,event.target.value)} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key]?"job-error-"+key:undefined}/>{errors[key]&&<small id={"job-error-"+key} role="alert">{errors[key]}</small>}</label>)}
    <div className={styles.resume}><label htmlFor="job-application-resumeUrl">Résumé <span aria-hidden="true">*</span></label>{session&&allowed?<ResumeUpload id="job-application-resumeUrl" name="resumeUrl" value={values.resumeUrl} onChange={url=>update("resumeUrl",url)} onBusy={setUploading} aria-invalid={Boolean(errors.resumeUrl)} aria-describedby="job-resume-error"/>:<input id="job-application-resumeUrl" type="file" accept=".pdf,.doc,.docx" disabled aria-label="Résumé"/>}{errors.resumeUrl&&<small id="job-resume-error" role="alert">{errors.resumeUrl}</small>}</div>
    <p className={styles.disclosure}>By applying, you share your contact details and résumé with the hiring team.</p>
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    <button type="submit" className="market-button" disabled={busy||uploading||auth?.state==="loading"}>{uploading?"Uploading résumé…":busy?"Submitting…":session?"Apply now":"Sign in to apply"}</button>
   </form>
  </>}
 </section>;
}
