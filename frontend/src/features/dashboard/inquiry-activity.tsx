"use client";
import {localePrefix} from "@the-property-pillar/contracts";
import {useEffect,useState} from "react";
import Link from "next/link";
import {LockKeyhole,MessageSquarePlus,Star} from "lucide-react";
import {apiRequest} from "@/lib/api/client";
import styles from "./dashboard.module.css";

type Note={id:string;text:string;author:string;createdAt:string};
export function InquiryActivity({id,locale,noteButtonLabel="Add internal note"}:{id:string;locale:string;noteButtonLabel?:string}){
  const [access,setAccess]=useState<{canAddNotes:boolean;reviewProfileId:string|null}>(),[notes,setNotes]=useState<Note[]>([]),[text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const path="/workspace/inquiries/"+encodeURIComponent(id);
  useEffect(()=>{const abort=new AbortController();setAccess(undefined);setNotes([]);setText("");setError("");apiRequest<{canAddNotes:boolean;reviewProfileId:string|null}>(path+"/activity",{signal:abort.signal}).then(async result=>{if(abort.signal.aborted)return;setAccess(result);if(result.canAddNotes){const rows=await apiRequest<Note[]>(path+"/notes",{signal:abort.signal});if(!abort.signal.aborted)setNotes(rows);}}).catch(e=>{if(!abort.signal.aborted)setError(e.message);});return()=>abort.abort();},[path]);
  if(!access)return error?<p role="alert">{error}</p>:null;
  if(!access.canAddNotes&&!access.reviewProfileId)return null;
  return <section className={`${styles.wideField} ${styles.inquiryActivity}`} aria-label="Inquiry activity">
    {access.reviewProfileId&&<Link className={styles.secondaryButton} href={`${localePrefix(locale)}/advertisers/${encodeURIComponent(access.reviewProfileId)}#advertiser-reviews`}><Star size={16}/>Rate and review this advertiser</Link>}
    {access.canAddNotes&&<><h3><LockKeyhole size={16}/>Internal notes</h3><small>Visible to the inquiry recipient and administrators.</small>
      <textarea aria-label="Internal note" rows={3} maxLength={4000} placeholder="Add a private follow-up note…" value={text} onChange={e=>{e.stopPropagation();setText(e.target.value);}} disabled={busy}/>
      <button type="button" className={styles.secondaryButton} disabled={busy||!text.trim()} onClick={async()=>{setBusy(true);setError("");try{await apiRequest(path+"/notes",{method:"POST",body:{text:text.trim()}});setText("");setNotes(await apiRequest<Note[]>(path+"/notes"));}catch(e){setError(e instanceof Error?e.message:"Could not save note.");}finally{setBusy(false);}}}><MessageSquarePlus size={16}/>{busy?"Saving…":noteButtonLabel}</button>
      {notes.length>0&&<ul>{notes.map(note=><li key={note.id}><strong>{note.author}</strong><time dateTime={note.createdAt}>{new Date(note.createdAt).toLocaleString()}</time><p>{note.text}</p></li>)}</ul>}
    </>}{error&&<p role="alert">{error}</p>}
  </section>;
}
