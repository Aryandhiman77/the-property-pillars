"use client";
import {type FormEvent} from "react";
import Image from "next/image";
import Link from "next/link";
import {CheckCircle2,Copy,House,MapPin,Navigation,Star,UserRound} from "lucide-react";
import type {Socket} from "socket.io-client";
import {localePrefix,type SkilledService} from "@the-property-pillar/contracts";
import {imageSource} from "@/lib/image-source";
import {ServiceMap} from "./service-map";
import {serviceTime} from "./service-progress";
import {useServiceTracking} from "./tracking-view";
import {canCancelService,serviceDate,serviceLabel} from "./service-display";
import {WorkerContactActions} from "./worker-contact-actions";
import {WorkerRecommendations} from "./worker-discovery";
import {BuyerTestCoordinates} from "./buyer-test-coordinates";
import {ServiceHeading,ServiceProgressCard} from "./service-request-sections";
import styles from "./worker-service-workspace.module.css";
import ui from "./service-request-ui.module.css";

type CompletionCode={available:boolean;code?:string;expiresAt:string;lockedUntil?:string|null};
export function CustomerServiceWorkspace({service:s,socket,connected,locale,busy,error,otp,onReveal,onCopy,onCancel,stars,onStars,review,onReview,onSubmitReview,back}:{
 service:SkilledService;socket:Socket|null;connected:boolean;locale:string;busy:boolean;error:string;otp?:CompletionCode;
 onReveal:(regenerate?:boolean)=>void;onCopy:()=>void;onCancel:()=>void;stars:number;onStars:(value:number)=>void;review:string;onReview:(value:string)=>void;onSubmitReview:(event:FormEvent<HTMLFormElement>)=>void;back:()=>void;
}){
 const active=["ACCEPTED","EN_ROUTE","ARRIVED"].includes(s.status);
 const tracking=useServiceTracking({service:s,socket,enabled:active&&s.permissions.track});
 const saved=tracking.snapshot?.selectedOrigin??tracking.snapshot?.startingOrigin,point=tracking.visible?tracking.point:undefined,live=Boolean(point&&tracking.status==="LIVE");
 const distance=tracking.route?.distanceMeters,radius=s.arrival?.radiusMeters??300,arrival=Boolean(s.arrival?.detectedAt||tracking.snapshot?.arrivalDetectedAt);
 const photo=imageSource(s.worker.photo)||"/images/account-avatar-placeholder.svg";
 const locationLabel=point?.source==="TEST"?"Test location":live?"Live location":point?"Last received location":saved?"Selected starting location":"Waiting for worker location";
 return <div className={ui.surface} role="region" aria-label="Customer service workspace">
  <ServiceHeading service={s} connected={connected} back={back}/>
  <section className={ui.customerBanner} data-status={s.status}><CheckCircle2 size={26}/><div><h2>{s.status==="PENDING"?"Request sent":s.status==="ACCEPTED"?"Request accepted":s.status==="EN_ROUTE"?"Worker on the way":s.status==="ARRIVED"?"Worker arrived":serviceLabel(s.status)}</h2><p>{s.status==="PENDING"?"Your worker will review and confirm the request.":s.status==="COMPLETED"?"Your service was completed using your completion OTP.":active?arrival?"Your completion OTP is ready. Share it only after the work is complete.":"The worker’s selected starting pin stays visible until live tracking begins.":"This service has ended."}</p></div></section>
  {error&&<p className={ui.error} role="alert">{error}</p>}
  <div className={ui.trackingGrid} data-customer="true">
   <section className={ui.card+" "+ui.mapCard} aria-label="Worker location and route"><div className={ui.mapHeading}><h2><MapPin/>Track your skilled worker</h2><span className={ui.distance}>Distance: {distance==null?"—":distance<1000?Math.round(distance)+" m":(distance/1000).toFixed(1)+" km"}</span></div>
    {active?<><ServiceMap point={point??saved} destination={tracking.destination} geometry={tracking.route?.geometry} arrivalRadiusMeters={radius} workerPhoto={s.worker.photo} customerPhoto={s.requester.photo}/><BuyerTestCoordinates point={tracking.destination} radiusMeters={radius}/><div className={ui.sharingStrip}><strong><Navigation size={18}/>Worker location</strong><span className={ui.connection}><i data-live={live}/>{locationLabel}</span>{point&&<small>Last update {serviceTime(new Date(point.receivedAt).toISOString())}</small>}<small>{live?"Your worker’s location updates automatically.":point?"Showing the last received position. Updates reconnect automatically.":"Showing the worker’s selected starting pin until live tracking begins."}</small></div><p className={ui.mapNote}>Your completion OTP appears when the worker reaches your {radius} m arrival area.</p></>:<div className={styles.closedMap}><MapPin size={28}/>{s.status==="PENDING"?"The worker’s starting pin will appear after acceptance.":"This service has ended. Live location sharing is off."}</div>}
   </section>
   <ServiceProgressCard service={s} className={ui.trackingProgress}/>
   <section className={ui.card+" "+ui.trackingCustomer} aria-label="Worker details"><h2><UserRound/>Your skilled worker</h2><div className={ui.identity}><Image src={photo} alt="" width={50} height={50} unoptimized className={ui.avatar}/><div><strong>{s.worker.name}</strong><p>{s.category}{s.worker.verified?" · Verified":""}</p></div></div>{s.worker.about&&<p className={ui.mapNote}>{s.worker.about}</p>}{s.worker.rate!=null&&<p className={ui.mapNote}><strong>{new Intl.NumberFormat(locale,{style:"currency",currency:s.worker.currency||"INR"}).format(s.worker.rate)}</strong> / {s.worker.rateType||"Service"}</p>}<div className={ui.participantActions}><WorkerContactActions worker={{id:s.worker.id,name:s.worker.name,trade:s.category,locale,travel:s.travelAvailable,busy:active}} hasPhone={s.worker.hasPhone===true} part="phone"/><Link className={ui.outline} href={localePrefix(locale)+"/advertisers/"+encodeURIComponent(s.worker.id)}>View profile</Link></div></section>
   <section className={ui.card+" "+ui.customerDestination} aria-label="Service details"><h2><House/>Service details</h2><div className={ui.address}><MapPin/><div><strong>Service address</strong><p>{s.destination?.address||[s.locality,s.city].filter(Boolean).join(", ")||"Not provided"}</p>{s.destination?.landmark&&<p>Landmark: {s.destination.landmark}</p>}{s.destination?.instructions&&<p>{s.destination.instructions}</p>}</div></div><div className={ui.customerWork}><strong>Work requested</strong><p>{s.description||s.workType}</p><small>Requested {serviceDate(s.createdAt)}</small></div>{s.cancellation&&<p className={ui.mapNote}>Cancelled by {s.cancellation.by}: {s.cancellation.reason}</p>}{s.rejectionReason&&<p className={ui.mapNote}>{s.rejectionReason}</p>}</section>
   {active&&<section className={ui.card+" "+ui.completion} aria-label="Customer completion code"><h2>Service completion OTP</h2><p>Share this code with your worker only after the work is complete.</p>{otp?.available&&otp.code?<><output className={ui.customerOtp} aria-label="Service Completion OTP">{otp.code}</output><small>Expires {serviceDate(otp.expiresAt)}</small><button type="button" className={ui.outline} onClick={onCopy}><Copy size={16}/>Copy code</button></>:<p>{otp&&!otp.available?"This code is expired or locked. Regenerate it after the cooldown.":arrival?"Loading your completion code…":"Your code appears when the worker reaches your arrival area."}</p>}{s.permissions.otp&&<button type="button" className={ui.outline} disabled={busy} onClick={()=>onReveal()}>{otp?.available?"Refresh completion code":"Show completion code"}</button>}{s.permissions.otp&&otp&&!otp.available&&<button type="button" className={ui.primary} disabled={busy||Boolean(otp.lockedUntil&&Date.parse(otp.lockedUntil)>Date.now())} onClick={()=>onReveal(true)}>Regenerate completion code</button>}</section>}
   {s.status==="COMPLETED"&&<section className={ui.card+" "+ui.completion}><h2>Service completed</h2>{s.review.submitted&&<p>Your review has been submitted.</p>}{s.review.eligible&&<form className={styles.reviewForm} onSubmit={onSubmitReview}><h3>Write a review</h3><div className={styles.reviewStars} aria-label="Overall rating">{[1,2,3,4,5].map(value=><button key={value} type="button" aria-label={value+" stars"} aria-pressed={stars>=value} onClick={()=>onStars(value)}><Star size={24} fill={stars>=value?"currentColor":"none"}/></button>)}</div><label>Your review<textarea required minLength={10} maxLength={2000} value={review} onChange={event=>onReview(event.target.value)}/></label><button type="submit" className={ui.primary} disabled={busy||!stars}>Submit review</button></form>}</section>}
  </div>
  {canCancelService(s)&&<div className={ui.customerCancel}><button type="button" className={ui.cancel} disabled={busy} onClick={onCancel}>Cancel service</button></div>}
  <div className={styles.recommendationSection}><WorkerRecommendations service={s} locale={locale}/></div>
 </div>;
}
