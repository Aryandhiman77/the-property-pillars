"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import Image from "next/image";
import {apiRequest} from "@/lib/api/client";
import {getRoleConfig} from "@/features/dashboard/role-config";
import {profileCompletionEvent} from "@/features/profiles/completion-state";
import type {AuthSession} from "./types";
import styles from "./account-summary.module.css";
export function AccountSummary({session,href,onManage}:{session:AuthSession;href?:string;onManage?:()=>void}){
 const [details,setDetails]=useState<{email?:string;percentage?:number}>({});
 useEffect(()=>{const c=new AbortController();setDetails({});
  void apiRequest<{email?:string}>("/account/profile",{signal:c.signal}).then(data=>{if(!c.signal.aborted)setDetails(value=>({...value,email:data.email}));}).catch(()=>{});
  if(session.role!=="ADMIN")void apiRequest<{percentage:number}>("/profiles/completion",{signal:c.signal}).then(data=>{if(!c.signal.aborted&&Number.isFinite(data.percentage))setDetails(value=>({...value,percentage:Math.min(100,Math.max(0,data.percentage))}));}).catch(()=>{});
  const changed=(event:Event)=>{const detail=(event as CustomEvent<{role:string;completion:{percentage:number}}>).detail;if(detail?.role===session.role&&Number.isFinite(detail.completion?.percentage))setDetails(value=>({...value,percentage:Math.min(100,Math.max(0,detail.completion.percentage))}));};
  window.addEventListener(profileCompletionEvent,changed);return()=>{c.abort();window.removeEventListener(profileCompletionEvent,changed);};
 },[session.userId,session.sessionId,session.role]);
 const contents=<><Image src={session.logoUrl||"/images/account-avatar-placeholder.svg"} width={42} height={42} alt="" unoptimized/><span className={styles.details}><span className={styles.name}><strong>{session.name}</strong><span>{getRoleConfig(session.role).shortLabel}</span></span><span className={styles.email}>{details.email||"Manage profile"}</span></span>{session.role!=="ADMIN"&&<span className={styles.progress} role="progressbar" aria-label="Profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={details.percentage} aria-valuetext={details.percentage===undefined?"Completion unavailable":`${details.percentage}% complete`}><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><circle cx="20" cy="20" r="17" pathLength="100" strokeDasharray={`${details.percentage??0} 100`}/></svg><span>{details.percentage===undefined?"—":`${details.percentage}%`}</span></span>}</>;
 return href?<Link className={styles.summary} href={href} onClick={onManage} aria-label={`Manage profile for ${session.name}`}>{contents}</Link>:<button className={styles.summary} type="button" onClick={onManage} aria-label={`Manage profile for ${session.name}`}>{contents}</button>;
}
