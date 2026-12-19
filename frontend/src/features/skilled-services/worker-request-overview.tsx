"use client";
import {Bell} from "lucide-react";
import type {SkilledService} from "@the-property-pillar/contracts";
import {CustomerRequest,ServiceActivity,ServiceContactHistory,ServiceHeading,ServiceNotes,ServiceProgressCard} from "./service-request-sections";
import ui from "./service-request-ui.module.css";
export function WorkerRequestOverview({service:s,connected,busy,error,locale,onAccept,onReject,back}:{service:SkilledService;connected:boolean;busy:boolean;error:string;locale:string;onAccept:()=>void;onReject:()=>void;back:()=>void}){
 const actions=<>{s.permissions.reject&&<button className={ui.outline} type="button" onClick={onReject} disabled={busy}>Reject Request</button>}{s.permissions.accept&&<button className={ui.primary} type="button" onClick={onAccept} disabled={busy}>Accept Request</button>}</>;
 return <div className={ui.surface} data-pending="true" aria-label="Service request details"><ServiceHeading service={s} connected={connected} back={back}/><section className={ui.banner}><span className={ui.bannerSymbol}><Bell size={25}/></span><div className={ui.bannerCopy}><h2>New service request</h2><p>Review the request before accepting.</p></div><div className={ui.bannerActions}>{actions}</div></section>{error&&<p role="alert" className={ui.error}>{error}</p>}{!s.permissions.accept&&s.permissions.reject&&<p className={ui.privacy}>Complete your active service using its OTP before accepting another request.</p>}<div className={ui.pendingGrid}><CustomerRequest service={s}/><ServiceProgressCard service={s}/><ServiceContactHistory service={s}/><ServiceActivity service={s} title="Service history"/><ServiceNotes service={s} locale={locale}/></div>{(s.permissions.accept||s.permissions.reject)&&<div className={ui.stickyActions}>{actions}</div>}</div>;
}
