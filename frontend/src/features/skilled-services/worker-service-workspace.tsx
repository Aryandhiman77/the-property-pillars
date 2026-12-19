"use client";
import {useRef,type ClipboardEvent} from "react";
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
import {ServiceActivity,ServiceContactHistory,ServiceCustomerDetails,ServiceHeading,ServiceNotes,ServiceProgressCard} from "./service-request-sections";
import styles from "./worker-service-workspace.module.css";
import ui from "./service-request-ui.module.css";

export function WorkerServiceWorkspace({service:s,socket,connected,locale,busy,error,code,onCode,onStart,onCancel,onComplete,back}:{
 service:SkilledService;socket:Socket|null;connected:boolean;locale:string;busy:boolean;error:string;code:string;
 onCode:(value:string)=>void;onStart:()=>void;onCancel:()=>void;onComplete:()=>void;back:()=>void;
}){
 const sharing=useWorkerTracking(),tracking=useServiceTracking({service:s,socket,workerView:true});
 const inputs=useRef<Array<HTMLInputElement|null>>([]);
 const active=["ACCEPTED","EN_ROUTE","ARRIVED"].includes(s.status),started=Boolean(s.tracking?.startedAt&&s.tracking.canReconnect),live=tracking.status==="LIVE"&&tracking.visible;
 const route=tracking.route,distance=route?.distanceMeters;
 const point=tracking.visible?tracking.point:(tracking.snapshot?.selectedOrigin??tracking.snapshot?.startingOrigin);
 const arrival=Boolean(s.arrival?.detectedAt||tracking.snapshot?.arrivalDetectedAt);
 const paste=(event:ClipboardEvent<HTMLInputElement>)=>{const value=event.clipboardData.getData("text").replace(/\D/g,"").slice(0,6);if(value){event.preventDefault();onCode(value);inputs.current[Math.min(value.length,5)]?.focus();}};
 const startButton=<button type="button" className={ui.primary} disabled={busy||sharing.restoring} onClick={onStart}><Play size={19}/>{busy?"Starting journey…":"Start journey"}</button>;
 return <div className={ui.surface} data-active={active&&!started||undefined} role="region" aria-label="Worker service workspace">
  <ServiceHeading service={s} connected={connected} back={back}/>
  {active&&<section className={ui.banner} data-accepted="true"><span className={ui.bannerSymbol}><CheckCircle2 size={28}/></span><div className={ui.bannerCopy}><h2>{!started?"Request accepted":arrival?"Worker arrived":"Journey in progress"}</h2><p>{!started?"Start your journey when you’re ready.":arrival?"Complete the work before asking for the customer’s OTP.":"Your location and route update automatically."}</p></div><div className={ui.bannerActions}>{!started&&startButton}{canCancelService(s)&&<button type="button" className={ui.cancel} onClick={onCancel} disabled={busy}>Cancel service</button>}</div></section>}
  {error&&<p role="alert" className={ui.error}>{error}</p>}
  <div className={ui.trackingGrid}>
   <section className={`${ui.card} ${ui.mapCard}`} aria-label="Route to customer">
    <div className={ui.mapHeading}><h2><MapPin/>Route to customer</h2><span className={ui.distance}>Distance: {distance==null?"—":distance<1000?Math.round(distance)+" m":(distance/1000).toFixed(1)+" km"}</span></div>
    {active?<ServiceMap point={point} destination={tracking.destination} geometry={route?.geometry} arrivalRadiusMeters={s.arrival?.radiusMeters??300} workerPhoto={s.worker.photo} customerPhoto={s.requester.photo}/>:<div className={styles.closedMap}><CheckCircle2 size={28}/>{s.status==="COMPLETED"?"Service completed. Location sharing has ended.":"This service has ended. Location sharing is off."}</div>}
    {active&&<div className={ui.sharingStrip}><strong><Navigation size={18}/>Location sharing</strong><span className={ui.connection}><i data-live={live}/>{!started?"Selected starting location":tracking.point?.source==="TEST"?"Test location":live?"Live location":sharing.message||"Connecting automatically"}</span>{tracking.point&&started&&<small>Last update {serviceTime(new Date(tracking.point.receivedAt).toISOString())}</small>}</div>}
    {active&&locationTestingEnabled&&<WorkerTestLocation key={s.id} serviceId={s.id} started={started} point={point}/>}
   </section>
   <ServiceProgressCard service={s} className={ui.trackingProgress}/>
   <ServiceActivity service={s} className={ui.activityCard}/>
   <ServiceCustomerDetails service={s}/>
   <ServiceContactHistory service={s} className={ui.trackingContacts}/>
   <ServiceNotes service={s} locale={locale}/>
   {active&&s.permissions.complete&&<form className={`${ui.card} ${ui.completion}`} onSubmit={event=>{event.preventDefault();if(/^[0-9]{6}$/.test(code)&&!busy)onComplete();}}><h2>Complete service</h2><p>Enter the customer’s code after completing the work.</p><fieldset className={styles.otpField}><legend>Completion OTP</legend><div className={styles.otpDigits}>{Array.from({length:6},(_,index)=><input key={index} ref={node=>{inputs.current[index]=node;}} aria-label={"Completion OTP digit "+(index+1)} value={code[index]||""} inputMode="numeric" autoComplete={index===0?"one-time-code":"off"} maxLength={index===0?6:1} disabled={busy} onPaste={paste} onChange={event=>{const value=event.target.value.replace(/\D/g,"");if(value.length>1){onCode(value.slice(0,6));inputs.current[Math.min(value.length,5)]?.focus();return;}const digits=code.padEnd(6," ").split("");digits[index]=value||" ";onCode(digits.join("").trimEnd());if(value)inputs.current[Math.min(index+1,5)]?.focus();}} onKeyDown={event=>{if(event.key==="Backspace"&&!code[index])inputs.current[Math.max(0,index-1)]?.focus();if(event.key==="ArrowLeft")inputs.current[Math.max(0,index-1)]?.focus();if(event.key==="ArrowRight")inputs.current[Math.min(5,index+1)]?.focus();}}/>)}</div></fieldset><button type="submit" className={ui.primary} disabled={busy||!/^[0-9]{6}$/.test(code)}>{busy?"Verifying…":"Verify OTP & complete"}</button></form>}
  </div>
  {canCancelService(s)&&<div className={ui.mobileCancel}><button type="button" className={ui.cancel} disabled={busy} onClick={onCancel}>Cancel service</button></div>}
  {active&&!started&&<div className={ui.stickyActions}>{startButton}</div>}
 </div>;
}
