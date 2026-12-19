"use client";
import Image from "next/image";
import {ArrowLeft,CalendarDays,ChevronDown,FileText,History,House,Layers,LockKeyhole,MapPin,Phone,UserRound,UsersRound,Zap} from "lucide-react";
import type {SkilledService} from "@the-property-pillar/contracts";
import {imageSource} from "@/lib/image-source";
import {InquiryActivity} from "@/features/dashboard/inquiry-activity";
import {serviceDate,serviceLabel} from "./service-display";
import {ServiceProgress} from "./service-progress";
import ui from "./service-request-ui.module.css";

export function ServiceHeading({service:s,connected,back}:{service:SkilledService;connected:boolean;back:()=>void}){
 return <header className={ui.detailHeading}><button type="button" className={ui.back} onClick={back}><ArrowLeft size={18}/>Back to service requests</button><div className={ui.titleRow}><div><h1>{s.workType}</h1><p>{s.category}</p></div><div className={ui.headingStatus}><span className={ui.instant}><Zap size={18}/>{s.mode==="INSTANT"?"Instant service":"Service request"}</span><span className={ui.connection}><i data-live={connected}/>{connected?"Live connected":"Connecting live updates"}</span><span className={ui.status} data-status={s.status}>{serviceLabel(s.status)}</span></div></div></header>;
}
function CustomerIdentity({service:s,compact=false}:{service:SkilledService;compact?:boolean}){
 const photo=imageSource(s.requester.photo);
 return <><span>{photo?<Image src={photo} alt="" width={50} height={50} unoptimized className={ui.avatar}/>:<span className={ui.avatar}>{s.requester.name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("")}</span>}</span><div><strong>{s.requester.name}</strong><p>{compact?s.city:s.category}</p></div></>;
}
export function CustomerRequest({service:s}:{service:SkilledService}){
 return <section className={`${ui.card} ${ui.request}`}><h2><UsersRound/>Customer request</h2><div className={ui.identity}><CustomerIdentity service={s}/><span className={ui.customerChip}>Customer</span></div><dl className={ui.facts}><div><MapPin/><span><dt>Location</dt><dd>{[s.locality,s.city].filter(Boolean).join(", ")||"Not provided"}</dd></span></div><div><UserRound/><span><dt>Contact source</dt><dd>{serviceLabel(s.contactSource||"HIRE")}</dd></span></div><div><CalendarDays/><span><dt>Requested on</dt><dd>{serviceDate(s.createdAt)}</dd></span></div></dl>{s.description&&s.description.trim()!==s.workType.trim()&&<div className={ui.customerWork}><strong>Work requested</strong><p>{s.description}</p></div>}<p className={ui.privacy}><LockKeyhole/>Exact address, pin and contact details are shared after acceptance.</p>{s.contactOnly&&<p className={ui.customerWork}>The customer needs to confirm the service address and work details before this request can be accepted.</p>}</section>;
}
export function ServiceProgressCard({service,className=""}:{service:SkilledService;className?:string}){
 return <section className={`${ui.card} ${ui.progressCard} ${className}`} aria-label="Service progress"><h2><Layers/>Service progress</h2><ServiceProgress service={service} variant="timeline"/></section>;
}
export function ServiceContactHistory({service:s,className=""}:{service:SkilledService;className?:string}){
 const interactions=s.interactions?.length?s.interactions:[{source:s.contactSource||"HIRE",at:s.createdAt}];
 return <details className={`${ui.card} ${ui.disclosure} ${ui.contactHistory} ${className}`} open><summary><FileText/>Contact interaction history<ChevronDown size={18}/></summary><ul>{interactions.map((entry,index)=><li key={entry.at+index}>{entry.source==="CALL"?"Call initiated":entry.source==="SHOW_NUMBER"?"Contact number requested":"Hire request submitted"}<time dateTime={entry.at}> · {serviceDate(entry.at)}</time></li>)}</ul></details>;
}
export function ServiceActivity({service:s,className="",title="Service activity"}:{service:SkilledService;className?:string;title?:string}){
 return <section className={`${ui.card} ${ui.historyCard} ${className}`} aria-label={title}><h2><History/>{title}</h2><ol className={ui.history}>{s.history.map((entry,index)=><li key={entry.at+index}><span className={ui.status} data-status={entry.status}>{serviceLabel(entry.status)}</span><time dateTime={entry.at}>· {serviceDate(entry.at)}</time>{entry.reason&&<p>{entry.reason}</p>}</li>)}</ol></section>;
}
export function ServiceNotes({service,locale}:{service:SkilledService;locale:string}){
 return <div className={`${ui.card} ${ui.notes}`}><InquiryActivity id={service.id} locale={locale} noteButtonLabel="Add note"/></div>;
}
export function ServiceCustomerDetails({service:s}:{service:SkilledService}){
 const phone=s.destination?.contactPhone;
 return <section className={`${ui.card} ${ui.trackingCustomer}`} aria-label="Customer details"><h2><UserRound/>Customer details</h2><div className={ui.identity}><CustomerIdentity service={s} compact/>{phone&&/^\+?[0-9]{7,15}$/.test(phone)&&<a className={ui.outline} href={"tel:"+phone}><Phone size={16}/>Call customer</a>}</div><div className={ui.address}><House/><div><strong>Service address</strong><p>{s.destination?.address||"Not shared for this service state"}</p>{s.destination?.landmark&&<p>Landmark: {s.destination.landmark}</p>}{s.destination?.instructions&&<p>{s.destination.instructions}</p>}</div></div><div className={ui.customerWork}><strong>Work requested</strong><p>{s.description||s.workType}</p></div></section>;
}
