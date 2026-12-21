"use client";

import MuiButton from "@mui/material/Button";
import {canApplyForJobs} from "@the-property-pillar/contracts";

import Link from "next/link";
import {Copy, Send} from "lucide-react";
import {apiRequest} from "@/lib/api/client";
import {useSession} from "@/features/auth/use-session";
import {useEffect,useState} from "react";
import type {DirectoryKey} from "@/config/marketplace";
import {publicTaskHref, type PublicTaskPath} from "@/config/public-tasks";
import {PropertyContact} from "./property-contact";
import {TrackedPhone} from "./tracked-phone";
import styles from "./directory.module.css";
import {useListingQuery} from "./use-listing-query";
import type {Listing} from "./directory";
import {WorkerContactActions} from "@/features/skilled-services/worker-contact-actions";

function WorkerListingContact({id,title,locale}:{id:string;title:string;locale:string}){
 const {data,error}=useListingQuery<Listing[]>("/public/workers?"+new URLSearchParams({item:id,limit:"1"})),item=data?.[0];
 if(!item)return <p role={error?"alert":"status"}>{error?"This worker is unavailable.":"Loading contact options…"}</p>;
 const availability=(item.data.businessProfile as {workerAvailability?:{travel:boolean;busy:boolean}}|undefined)?.workerAvailability;
 return <WorkerContactActions worker={{id:String(item.data.advertiserId),name:title,trade:String(item.data.trade||"Skilled worker"),locale,travel:availability?.travel,busy:availability?.busy}} hasPhone={item.data.hasPhone===true} masked={String(item.data.contactPhoneMasked??"")}/>;
}

const actions: Partial<Record<DirectoryKey, {path: PublicTaskPath; label: string}>> = {
  projects: {path: "properties/enquire", label: "Enquire about this project"},
  jobs: {path: "jobs/apply", label: "Apply for this job"},
};

function SaveJob({id}:{id:string}) {
  const {session}=useSession();
  const [saved,setSaved]=useState<boolean|null>(null),[error,fail]=useState(""),[busy,setBusy]=useState(false);
  const role=session?.role;
  useEffect(()=>{
    if(!canApplyForJobs(role))return;
    const c=new AbortController();
    apiRequest<{saved:boolean}>("/profiles/saved-jobs/"+id,{signal:c.signal}).then(r=>setSaved(r.saved)).catch(e=>{if(!c.signal.aborted)fail(e.message);});
    return ()=>c.abort();
  },[id,role]);
  if(!canApplyForJobs(role))return null;
  return <><MuiButton type="submit" className={styles.secondaryButton} disabled={busy || saved===null} aria-pressed={saved??false} onClick={async()=>{
    setBusy(true);try{const r=await apiRequest<{saved:boolean}>("/profiles/saved-jobs/"+id,{method:saved?"DELETE":"PUT"});setSaved(r.saved);fail("");}
    catch(e){fail(e instanceof Error?e.message:"Could not save this job.");}finally{setBusy(false);}
  }}>{saved?"Remove saved job":"Save job"}</MuiButton>{error&&<small role="alert">{error}</small>}</>;
}

export function ListingActions({kind, id, title, locale, phone, whatsapp, acceptingApplications,hasPhone,maskedPhone}: {
  kind: DirectoryKey; id: string; title: string; locale: string; phone?: string; whatsapp?: string; acceptingApplications?: boolean;hasPhone?:boolean;maskedPhone?:string;
}) {
  const [feedback, setFeedback] = useState("");
  const applicationsClosed = kind === "jobs" && acceptingApplications === false;
  const action = applicationsClosed ? undefined : actions[kind];
  const params = new URLSearchParams({title});
  if (kind !== "materials") params.set("record", id);
  if (kind === "projects") params.set("kind", "project");
  const directPhone = kind !== "properties" && phone && /^\+?[0-9]{8,15}$/.test(phone) ? phone : "";
  const whatsAppNumber = kind !== "properties" && whatsapp && /^\+[0-9]{8,15}$/.test(whatsapp) ? whatsapp.slice(1) : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setFeedback("Link copied.");
    } catch {
      setFeedback("Copy the page address from your browser to share it.");
    }
  }

  return (
    <div className={styles.actions}>
      {kind === "professionals" && <PropertyContact id={id} locale={locale} professionalTitle={title} masked={hasPhone?(maskedPhone||"Mobile number available"):undefined} />}
      {kind === "workers" && <WorkerListingContact id={id} title={title} locale={locale}/>}
      {kind === "materials" && <PropertyContact id={id} locale={locale} materialTitle={title} triggerLabel="Request this material" />}
      {kind==="jobs" && <SaveJob id={id}/>}
      {applicationsClosed && <p>Applications have closed.</p>}
      {action && <Link className={styles.primaryButton} href={publicTaskHref(locale, action.path, params)}>
        <Send size={16} aria-hidden="true" />{action.label}
      </Link>}
      {kind!=="workers"&&kind!=="professionals"&&(directPhone||hasPhone)&&<TrackedPhone kind={kind} id={id} locale={locale} masked={directPhone||undefined}/>}
      {whatsAppNumber && <a href={"https://wa.me/" + whatsAppNumber} target="_blank" rel="noopener noreferrer" className={styles.secondaryButton}>WhatsApp</a>}
      {kind === "dealers" && !directPhone && !whatsAppNumber && <a href="#dealer-properties" className={styles.secondaryButton}><Send size={16} aria-hidden="true" /> Enquire about a listing</a>}
      <MuiButton onClick={() => void copyLink()} type="button" className={styles.clearButton}><Copy size={16} aria-hidden="true" />Copy page link</MuiButton>
      {feedback && <div className={styles.feedback} role="status">{feedback}</div>}
    </div>
  );
}
