"use client";
import {useEffect,useState} from "react";
import {CheckCircle2,MapPin,Navigation,Play} from "lucide-react";
import type {Socket} from "socket.io-client";
import type {SkilledService} from "@the-property-pillar/contracts";
import {ServiceMap} from "./service-map";
import {useServiceTracking} from "./tracking-view";
import {useWorkerTracking} from "./worker-tracking-context";
import {canCancelService} from "./service-display";
import {serviceTime} from "./service-progress";
import {WorkerTestLocation} from "./worker-test-location";
import {locationTestingEnabled} from "./location-testing";
import {ServiceCustomerDetails,ServiceHeading,ServiceProgressCard} from "./service-request-sections";
import {ServiceCompletionDialog} from "./service-completion-dialog";
import styles from "./worker-service-workspace.module.css";
import ui from "./service-request-ui.module.css";

export function WorkerServiceWorkspace({service:s,socket,connected,busy,error,code,onCode,onStart,onArrived,onCancel,onComplete,back}:{
 service:SkilledService;socket:Socket|null;connected:boolean;locale:string;busy:boolean;error:string;code:string;
 onCode:(value:string)=>void;onStart:()=>void;onArrived:()=>void;onCancel:()=>void;onComplete:()=>void;back:()=>void;
}){
 const sharing=useWorkerTracking(),tracking=useServiceTracking({service:s,socket,workerView:true});
 const [completing,setCompleting]=useState(false);
 useEffect(()=>{if(s.status!=="ARRIVED")setCompleting(false);},[s.status]);
 const active=["ACCEPTED","EN_ROUTE","ARRIVED"].includes(s.status),started=Boolean(s.tracking?.startedAt&&s.tracking.canReconnect),live=tracking.status==="LIVE"&&tracking.visible;
 const route=tracking.route,distance=route?.distanceMeters;
 const point=tracking.visible?tracking.point:(tracking.snapshot?.selectedOrigin??tracking.snapshot?.startingOrigin);
 const arrival=Boolean(s.arrival?.detectedAt||tracking.snapshot?.arrivalDetectedAt);
 const nextAction=!active?null:s.status==="ARRIVED"&&s.permissions.complete?
  <button type="button" className={ui.primary} disabled={busy} onClick={()=>{onCode("");setCompleting(true);}}>Complete service</button>:
  !started?<button type="button" className={ui.primary} disabled={busy||sharing.restoring} onClick={onStart}><Play size={19}/>{busy?"Starting journey…":"Start journey"}</button>:
  s.permissions.progress?<button type="button" className={ui.primary} disabled={busy||!arrival} onClick={onArrived} title={!arrival?"Reach the customer's arrival area to confirm arrival.":undefined}>Mark as arrived</button>:null;
 return <div className={ui.surface} data-active={Boolean(nextAction)||undefined} role="region" aria-label="Worker service workspace">
  <ServiceHeading service={s} connected={connected} back={back}/>
  {active&&<section className={ui.banner} data-accepted="true"><span className={ui.bannerSymbol}><CheckCircle2 size={28}/></span><div className={ui.bannerCopy}><h2>{s.status==="ARRIVED"?"Worker arrived":!started?"Request accepted":"Worker on the way"}</h2><p>{s.status==="ARRIVED"?"Complete the work, then request the customer's completion OTP.":!started?"Start your journey when you’re ready.":arrival?"You are in the customer's arrival area. Choose Mark as arrived when you arrive.":"Your location and route update automatically."}</p></div><div className={ui.bannerActions}>{nextAction}{canCancelService(s)&&<button type="button" className={ui.cancel} onClick={onCancel} disabled={busy}>Cancel service</button>}</div></section>}
  {error&&!completing&&<p role="alert" className={ui.error}>{error}</p>}
  <div className={ui.trackingGrid}>
   <section className={ui.card+" "+ui.mapCard} aria-label="Route to customer">
    <div className={ui.mapHeading}><h2><MapPin/>Route to customer</h2><span className={ui.distance}>Distance: {distance==null?"—":distance<1000?Math.round(distance)+" m":(distance/1000).toFixed(1)+" km"}</span></div>
    {active?<ServiceMap point={point} destination={tracking.destination} geometry={route?.geometry} arrivalRadiusMeters={s.arrival?.radiusMeters??300} workerPhoto={s.worker.photo} customerPhoto={s.requester.photo}/>:<div className={styles.closedMap}><CheckCircle2 size={28}/>{s.status==="COMPLETED"?"Service completed. Location sharing has ended.":"This service has ended. Location sharing is off."}</div>}
    {active&&<div className={ui.sharingStrip}><strong><Navigation size={18}/>Location sharing</strong><span className={ui.connection}><i data-live={live}/>{!started?"Selected starting location":tracking.point?.source==="TEST"?"Test location":live?"Live location":sharing.message||"Connecting automatically"}</span>{tracking.point&&started&&<small>Last update {serviceTime(new Date(tracking.point.receivedAt).toISOString())}</small>}{started&&s.status!=="ARRIVED"&&<small>{arrival?"You are nearby. Confirm your arrival using Mark as arrived.":"Mark as arrived becomes available inside the customer's arrival area."}</small>}</div>}
    {active&&locationTestingEnabled&&<WorkerTestLocation key={s.id} serviceId={s.id} started={started} point={point}/>}
   </section>
   <ServiceProgressCard service={s} className={ui.trackingProgress}/>
   <ServiceCustomerDetails service={s}/>
  </div>
  {canCancelService(s)&&<div className={ui.mobileCancel}><button type="button" className={ui.cancel} disabled={busy} onClick={onCancel}>Cancel service</button></div>}
  {nextAction&&<div className={ui.stickyActions}>{nextAction}</div>}
  <ServiceCompletionDialog open={completing&&s.status==="ARRIVED"} code={code} onCode={onCode} busy={busy} error={error} onClose={()=>setCompleting(false)} onComplete={onComplete}/>
 </div>;
}
