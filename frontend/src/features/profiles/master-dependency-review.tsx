"use client";
import {useEffect,useState} from "react";
import MuiButton from "@mui/material/Button";
import {apiRequest} from "@/lib/api/client";

type Change={id:string;action:string;before:Record<string,unknown>|null;after:Record<string,unknown>;createdAt:string;actor:{fullName:string}};
type Review={dependencies:{references:{label:string;count:number}[];descendants:number;activeDescendants:number;legacyCandidates:number};history:Change[];next:string|null};
export function MasterDependencyReview({id,onReady}:{id:string;onReady:(ready:boolean)=>void}){
  const [review,setReview]=useState<Review|null>(null),[problem,setProblem]=useState(""),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();setReview(null);setProblem("");onReady(false);
    apiRequest<Review>("/profiles/masters/"+encodeURIComponent(id)+"/review",{signal:controller.signal})
      .then(value=>{if(!controller.signal.aborted){setReview(value);onReady(true);}})
      .catch(error=>{if(!controller.signal.aborted)setProblem(error.message);});
    return ()=>controller.abort();
  },[id,retry,onReady]);
  if(!review)return <div aria-live="polite"><p>{problem||"Loading dependencies and history…"}</p>{problem&&<MuiButton onClick={()=>setRetry(value=>value+1)}>Retry review</MuiButton>}</div>;
  const dependencies=review.dependencies;
  return <section aria-label="Dependencies and audit history" style={{marginBlock:16,padding:16,border:"1px solid #d6e2e5",borderRadius:10}}>
    <h3>Dependency review</h3>
    <p>Deactivation removes this option from new selections. Saved records and their identifiers are retained. Descendants may become unavailable through their inactive parent.</p>
    <p>{dependencies.descendants} child entries ({dependencies.activeDescendants} active). {dependencies.legacyCandidates} possible legacy listing references; these need review and are not confirmed category matches.</p>
    {dependencies.references.length?<ul>{dependencies.references.map(row=><li key={row.label}>{row.label}: {row.count} links</li>)}</ul>:<p>No direct linked records.</p>}
    <h3>Change history</h3>
    <p>History starts when this audit feature was installed. Earlier edits are not reconstructed.</p>
    {review.history.length?<ol>{review.history.map(change=>{
      const keys=Object.keys(change.after).filter(key=>key!=="updatedAt"&&JSON.stringify(change.before?.[key])!==JSON.stringify(change.after[key]));
      return <li key={change.id} style={{marginBlock:8}}><strong>{change.action.toLowerCase()}</strong> · {change.actor.fullName} · <time dateTime={change.createdAt}>{new Date(change.createdAt).toLocaleString()}</time>
        <details><summary>{keys.join(", ")||"Saved entry"}</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:12}}>{JSON.stringify({before:change.before,after:change.after},null,2)}</pre></details></li>;
    })}</ol>:<p>No changes recorded yet.</p>}
    {problem&&<p role="alert">{problem}</p>}
    {review.next&&<MuiButton disabled={busy} onClick={async()=>{
      setBusy(true);setProblem("");try{const more=await apiRequest<Review>("/profiles/masters/"+encodeURIComponent(id)+"/review?cursor="+encodeURIComponent(review.next!));
        setReview(previous=>previous?{...previous,history:[...previous.history,...more.history],next:more.next}:previous);
      }catch(error){setProblem(error instanceof Error?error.message:"Could not load history");}finally{setBusy(false);}
    }}>Load older changes</MuiButton>}
  </section>;
}
