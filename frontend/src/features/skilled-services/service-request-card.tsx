"use client";
import {ArrowRight,CalendarDays,CheckCircle2,Clock3,Info} from "lucide-react";
import type {SkilledService} from "@the-property-pillar/contracts";
import {serviceLabel} from "./service-display";
import ui from "./service-request-ui.module.css";

export function ServiceRequestCard({service:s,worker,serverNow,onOpen}:{service:SkilledService;worker:boolean;serverNow:number;onOpen:(action?:"accept"|"reject")=>void}){
 const waiting=Math.max(0,Math.floor((serverNow-Date.parse(s.createdAt))/60000));
 const completed=s.completedAt?Math.max(0,Math.floor((Date.parse(s.completedAt)-Date.parse(s.acceptedAt||s.createdAt))/60000)):null;
 const requested=new Date(s.createdAt),date=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short"}).format(requested)+" · "+new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"}).format(requested);
 return <article className={ui.requestCard} data-status={s.status} aria-label={s.workType}>
  <div className={ui.cardTitle}><h3>{s.workType}</h3><span className={ui.status} data-status={s.status}>{serviceLabel(s.status)}</span></div>
  <p className={ui.person}>{worker?s.requester.name:s.worker.name}{s.city?` · ${s.city}`:""}</p>
  <div className={ui.dateRow}><time dateTime={s.createdAt}><CalendarDays size={18}/>{date}</time>{s.status==="PENDING"&&<span className={ui.waiting}><Clock3 size={17}/>Waiting {waiting<1?"<1":waiting} min</span>}</div>
  {(s.cancellation||s.rejectionReason)&&<p className={ui.cardOutcome} data-tone="danger"><Info size={18}/>{s.cancellation?.reason||s.rejectionReason}</p>}
  {completed!==null&&<p className={ui.cardOutcome} data-tone="success"><CheckCircle2 size={18}/>Completed in {completed<1?"<1":completed} min</p>}
  {s.status==="ARRIVED"&&<p className={ui.cardOutcome}>Worker arrived · Awaiting completion OTP</p>}
  <div className={ui.cardActions}>
   {s.permissions.reject&&<button type="button" className={ui.outline} onClick={()=>onOpen("reject")}>Reject</button>}
   {s.permissions.accept&&<button type="button" className={ui.primary} onClick={()=>onOpen("accept")}>Accept</button>}
   <button type="button" className={ui.viewDetails} onClick={()=>onOpen()}>{s.review.eligible?"Write a review":"View details"}<ArrowRight size={18}/></button>
  </div>
 </article>;
}
