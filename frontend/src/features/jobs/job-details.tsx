"use client";
import {ContentCardSkeletons} from "@/components/ui/content-skeleton";
import Link from "next/link";
import {localePrefix} from "@the-property-pillar/contracts";
import {HomeRail} from "@/features/home/home-rail";
import {useListingQuery} from "@/features/marketplace/use-listing-query";
import type {Listing} from "@/features/marketplace/directory";
import {ReportProblem} from "@/features/marketplace/property-report";
import {publicTaskHref} from "@/config/public-tasks";
import {JobBookmark,JobCard,jobFacts,jobText} from "./job-card";
import styles from "./jobs.module.css";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";
import {CatalogueLabel} from "@/features/marketplace/catalogue-label";
export function JobDetails({item,locale}:{item:Listing;locale:string}) {
  const session=useMarketplaceSession();
  const facts=jobFacts(item,locale),prefix=localePrefix(locale);
  const related=useListingQuery<Listing[]>(`/public/jobs/${encodeURIComponent(item.id)}/similar`);
  const jobs=[...new Map((related.data??[]).filter(job=>job.id!==item.id).map(job=>[job.id,job])).values()].slice(0,20);
  const employerProfile=jobText(item.data.employerProfileId),openJobs=prefix+"/jobs?"+new URLSearchParams({q:facts.employer});
  const entries=(key:string)=>Array.isArray(item.data[key])?(item.data[key] as unknown[]).map(jobText).filter(Boolean):[];
  const skills=entries("skills"),closed=item.data.acceptingApplications===false;
  return <article className={styles.detail} data-job-details>
    <header className={styles.detailHeading}><div><h1>{item.title}</h1><p>{facts.employer&&<strong>{facts.employer}</strong>}{facts.location&&<span>{facts.location}</span>}<Link href={employerProfile?`${prefix}/advertisers/${encodeURIComponent(employerProfile)}`:openJobs}>{employerProfile?"View employer profile":"View employer jobs"}</Link></p></div><JobBookmark id={item.id} locale={locale}/></header>
    <dl className={styles.summary}>{[["Salary range",facts.salary],["Employment type",facts.employment],["Work mode",facts.mode],["Experience",facts.experience]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"Not specified"}</dd></div>)}</dl>
    <div className={styles.detailLayout}><div className={styles.content}>
      {jobText(item.data.category)&&<p>Job category: <CatalogueLabel kind="JOB_CATEGORY" value={jobText(item.data.category)} fallback="Saved job category"/></p>}
      {item.description&&<section><h2>Job description</h2><p>{item.description}</p></section>}
      {[["responsibilities","Key responsibilities"],["qualifications","Required qualifications"]].map(([key,title])=>entries(key).length>0&&<section key={key}><h2>{title}</h2><ul>{entries(key).map((value,index)=><li key={index}>{value}</li>)}</ul></section>)}
      {skills.length>0&&<section><h2>Technical skills</h2><ul className={styles.skills}>{skills.map(skill=><li key={skill}>{skill}</li>)}</ul></section>}
      {entries("benefits").length>0&&<section><h2>Benefits</h2><ul>{entries("benefits").map((value,index)=><li key={index}>{value}</li>)}</ul></section>}
    </div><aside className={styles.sidebar}>
      <section><h2>Apply for this role</h2><p>Submit your application and resume.</p>{session?.role==="BLUE_COLLAR_WORKER"?<p>Job applications are unavailable for skilled worker accounts.</p>:closed?<p role="status">Applications have closed.</p>:<Link className={styles.button} href={publicTaskHref(locale,"jobs/apply",new URLSearchParams({record:item.id,title:item.title}))}>Apply now</Link>}<h3>Application process</h3><ol className={styles.process}><li>Submit application</li><li>Employer review</li><li>Interview if shortlisted</li></ol></section>
      <section><h2>About the employer</h2>{facts.employer&&<p>{facts.employer}</p>}<p>Employer profile and current opportunities.</p>{employerProfile&&<Link href={`${prefix}/advertisers/${encodeURIComponent(employerProfile)}`}>View employer profile</Link>}<Link href={openJobs}>View open jobs</Link></section>
      <ReportProblem target="jobs" id={item.id} title={item.title}/>
    </aside></div>
    <section className={styles.similar} aria-labelledby="similar-jobs"><h2 id="similar-jobs">Similar jobs</h2>{related.error?<p role="status">Similar jobs could not be loaded.</p>:!related.data?<ContentCardSkeletons kind="job" layout="rail" count={3} label="Loading similar jobs"/>:jobs.length?<HomeRail label="Similar jobs" stateKey={"similar-jobs-"+item.id} className={styles.jobRail}>{jobs.map(job=><JobCard key={job.id} item={job} locale={locale}/>)}</HomeRail>:<p>No other published jobs are available yet.</p>}</section>
  </article>;
}
