"use client";
import { useEffect, useState, type FormEvent } from "react";
import Dialog from "@mui/material/Dialog";
import Image from "next/image";
import Link from "next/link";
import { X, ArrowLeft, Navigation, Phone } from "lucide-react";
import {
  localePrefix,
  type SkilledService,
} from "@the-property-pillar/contracts";
import type { AuthSession } from "@/features/auth/types";
import { apiRequest } from "@/lib/api/client";
import { imageSource } from "@/lib/image-source";
import { InquiryActivity } from "@/features/dashboard/inquiry-activity";
import { useServiceSocket, currentFix } from "./realtime";
import { CustomerTracking } from "./tracking-view";
import { WorkerSharing } from "./worker-sharing";
import {useWorkerTracking} from "./worker-tracking-context";
import {TrackingOriginEditor,type TrackingOrigin} from "./tracking-origin-editor";
import css from "./services.module.css";
import {WorkerRecommendations} from "./worker-discovery";
import {WorkerContactActions} from "./worker-contact-actions";
import {capabilities} from "./request-service";
import {liveTrackingGpsPolicy,type GpsPolicy} from "./gps";
import {canCancelService,serviceLabel,serviceDate} from "./service-display";
import {WorkerAcceptanceLocation,type AcceptanceLocation} from "./worker-acceptance-location";
import {WorkerServiceWorkspace} from "./worker-service-workspace";
import {CustomerServiceWorkspace} from "./customer-service-workspace";
import {WorkerRequestOverview} from "./worker-request-overview";
export {serviceLabel,serviceDate} from "./service-display";
const date = serviceDate;
function ServiceProgress({service:s}:{service:SkilledService}){
 const stages:[[string,string|null],...[string,string|null][]]=[["Request submitted",s.createdAt],["Request accepted",s.acceptedAt],["Worker on the way",s.enRouteAt],["Worker arrived",s.arrivedAt],["Service completed",s.completedAt]];
 return <section className={css.panel}><h2>Service Progress</h2><ol className={css.timeline}>{stages.map(([label,at])=><li key={label} data-done={Boolean(at)}>{label}{at&&<time className={css.small} dateTime={at}>{date(at)}</time>}</li>)}{s.cancellation&&<li data-done="true">Cancelled · {s.cancellation.by}<time dateTime={s.cancellation.at}>{date(s.cancellation.at)}</time></li>}{s.rejectedAt&&<li data-done="true">Rejected<time dateTime={s.rejectedAt}>{date(s.rejectedAt)}</time></li>}</ol></section>;
}
export function ServiceDetail({
  service: s,
  session,
  locale,
  update,
  back,
  initialAction,
}: {
  service: SkilledService;
  session: AuthSession;
  locale: string;
  update: (service?: SkilledService) => Promise<void>;
  back: () => void;
  initialAction?: string | null;
}) {
  const [acceptanceLocation,setAcceptanceLocation]=useState<AcceptanceLocation>();
  const sharing=useWorkerTracking(),[origin,setOrigin]=useState<TrackingOrigin>();
  useEffect(()=>{setAcceptanceLocation(undefined);},[s.id]);
  const [gpsPolicy,setGpsPolicy]=useState<GpsPolicy>({});
  useEffect(()=>{void capabilities().then(setGpsPolicy).catch(()=>{});},[]);
  const { socket, connected } = useServiceSocket(session),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState<
      "accept" | "cancel" | "reject" | "resume" | "mode" | null
    >(() =>
      initialAction === "accept" && s.permissions.accept
        ? "accept"
        : initialAction === "reject" && s.permissions.reject
          ? "reject"
          : initialAction === "cancel" && canCancelService(s)
            ? "cancel"
            : null,
    ),
    [otp, setOtp] = useState<{
      available: boolean;
      code?: string;
      expiresAt: string;
      lockedUntil?: string | null;
    }>(),
    [stars, setStars] = useState(0),
    [review, setReview] = useState(""),
    [code, setCode] = useState("");
  const active = ["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(s.status),
    worker = session.role === "BLUE_COLLAR_WORKER",
    admin = session.role === "ADMIN",
    path = "/skilled-worker-services/" + s.id;
  useEffect(()=>{setOtp(undefined);},[s.id]);
  useEffect(()=>{
    if(worker||admin||!active||!s.permissions.otp||s.mode!=="INSTANT"||!s.arrival?.detectedAt)return;
    const controller=new AbortController();
    void apiRequest<{available:boolean;code?:string;expiresAt:string;lockedUntil?:string|null}>(path+"/completion-otp",{signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setOtp(value);}).catch(()=>{});
    return()=>controller.abort();
  },[s.id,s.version,s.permissions.otp,s.arrival?.detectedAt,s.mode,path,active,worker,admin]);
  useEffect(() => {
    if (["COMPLETED", "CANCELLED", "REJECTED"].includes(s.status)) {
      setConfirm(null);
      setOtp(undefined);
      if(sharing.serviceId===s.id)sharing.stop();
      setCode("");
    }
  }, [s.status, s.id, sharing]);
  async function act(action: string, body: unknown = {}) {
    setBusy(true);
    setError("");
    try {
      const next = await apiRequest<SkilledService>(path + "/" + action, {
        method: "POST",
        body,
      });
      if (action === "complete") {
        setOtp(undefined);
        sharing.stop();
        setCode("");
      }
      if (action === "tracking/pause") sharing.stop();
      await update(next);
      return next;
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The service could not be updated.",
      );
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  async function confirmAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirm || busy) return;
    const form = new FormData(event.currentTarget),
      action = confirm;
    setError("");
    setBusy(true);
    try {
      let body: Record<string, unknown> = {},
        endpoint: string = action,
        key: string | undefined;
      if (action === "cancel" || action === "reject")
        body = {
          reason: [form.get("reason"), String(form.get("comment") ?? "").trim()]
            .filter(Boolean)
            .join(": "),
        };
      if (action === "accept") {
        if(!acceptanceLocation)throw new Error("Choose your starting pin and confirm its address before accepting.");
        body={consent:true,startingLocation:{...acceptanceLocation,confirmed:true},transportMode:"DRIVE"};
      }
      if (action === "resume") {
        if (s.mode === "INSTANT") {
          if (form.get("consent") !== "on")
            throw new Error("Explicit consent to share location is required.");
          key = crypto.randomUUID();
          body = {
            consent: true,
            publisherKey: key,
            ...(origin && !origin.fix ? {selectedPin:origin.pin} : {initialFix:await currentFix(liveTrackingGpsPolicy(gpsPolicy))}),
            transportMode: "DRIVE",
          };
        } else body = { consent: false };
        endpoint = "tracking/resume";
      }
      if (action === "mode") {
        body = {
          mode: s.mode === "INSTANT" ? "NORMAL" : "INSTANT",
          consent: true,
          ...(s.mode === "NORMAL"
            ? {
                latitude: Number(form.get("latitude")),
                longitude: Number(form.get("longitude")),
                deviceLocation:await currentFix(gpsPolicy),
              }
            : {}),
        };
      }
      const next = await apiRequest<SkilledService>(path + "/" + endpoint, {
        method: "POST",
        body,
      });
      if (key) {
        if(next.tracking?.source==="GPS")sharing.start(next,key);
        else sharing.stop();
      }
      setConfirm(null);
      await update(next);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The service could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function startThisService(){
    if(busy)return;
    setBusy(true);setError("");
    try{const next=await sharing.begin(s);if(next)await update(next);}
    catch(error){setError(error instanceof Error?error.message:"The service could not be started.");}
    finally{setBusy(false);}
  }
  async function reveal(regenerate = false) {
    setBusy(true);
    setError("");
    try {
      setOtp(
        await apiRequest(
          path + "/completion-otp" + (regenerate ? "/regenerate" : ""),
          regenerate ? { method: "POST", body: {} } : {},
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Completion code unavailable.");
    } finally {
      setBusy(false);
    }
  }
  async function submitReview(event: FormEvent) {
    event.preventDefault();
    if (stars < 1) {
      setError("Choose a star rating first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest(path + "/review", {
        method: "POST",
        body: { stars, body: review },
      });
      setReview("");
      await update();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit review.");
    } finally {
      setBusy(false);
    }
  }
  const destination = s.destination;
  return (
    <div className={css.root}>
      {worker&&s.status==="PENDING" ? <WorkerRequestOverview service={s} connected={connected} busy={busy} error={error} locale={locale} onAccept={()=>setConfirm("accept")} onReject={()=>setConfirm("reject")} back={back}/> : worker&&s.mode==="INSTANT"&&!s.contactOnly ? <WorkerServiceWorkspace service={s} socket={socket} connected={connected} locale={locale} busy={busy} error={error} code={code} onCode={setCode} onStart={()=>void startThisService()} onCancel={()=>setConfirm("cancel")} onComplete={()=>void act("complete",{code})} back={back}/> : !worker&&!admin&&s.mode==="INSTANT"&&!s.contactOnly ? <CustomerServiceWorkspace service={s} socket={socket} connected={connected} locale={locale} busy={busy} error={error} otp={otp} onReveal={regenerate=>void reveal(regenerate)} onCopy={()=>{if(!otp?.code)return;if(!navigator.clipboard){setError("Copy is unavailable. Read the completion code from this screen.");return;}void navigator.clipboard.writeText(otp.code).catch(()=>setError("Copy is unavailable. Read the completion code from this screen."));}} onCancel={()=>setConfirm("cancel")} stars={stars} onStars={setStars} review={review} onReview={setReview} onSubmitReview={event=>void submitReview(event)} back={back}/> : <>
      <header className={css.head}>
        <div>
          <button type="button" className={css.secondary} onClick={back}>
            <ArrowLeft size={15} />
            All service requests
          </button>
          <nav className={css.small} aria-label="Breadcrumb"><Link href={localePrefix(locale)||"/"}>Home</Link> / <button type="button" onClick={back}>My Services</button> / Service Details</nav>
          <h1>{worker?s.workType:s.contactOnly?"Contact enquiry":s.status==="PENDING"?"Service Request":active?"Track Your Service":"Service History"}</h1>
          {!worker&&<p className={css.muted}>{active?"Stay updated with your skilled worker’s arrival and service progress.":s.workType}</p>}
          {!worker && (
            <div className={css.identity}>
              {imageSource(s.worker.photo) && (
                <Image
                  src={imageSource(s.worker.photo)!}
                  alt={s.worker.name}
                  width={40}
                  height={40}
                  unoptimized
                  className={css.avatar}
                />
              )}
              <strong>{s.worker.name}</strong>
            </div>
          )}
          <p className={css.muted}>
            Requested {date(s.createdAt)} ·{" "}
            {s.mode === "INSTANT" ? "Instant service" : "Normal service"} ·{" "}
            {s.category}
          </p>
        </div>
        <span className={css.badge} data-status={s.status}>
          {serviceLabel(s.status)}
        </span>
      </header>
      <p className={css.small}>
        {connected
          ? "Connected to live service updates"
          : "Reconnecting live updates. Saved service data remains available."}
      </p>
      {error && (
        <p className={css.error} role="alert">
          {error}
        </p>
      )}
      <div className={css.trackingLayout} style={{ marginTop: 20 }}>
        {s.contactOnly&&<section className={css.panel}><h2>Address and work details pending</h2><p>{worker?"The customer viewed your number. This contact enquiry can be accepted after the customer confirms their service address and work details.":"Your phone contact has been recorded. Choose Complete request below to select an address and describe the work."}</p>{worker&&s.contact&&<p>{s.contact.name} · <a href={"tel:"+s.contact.phone}>{s.contact.phone}</a></p>}</section>}
        <div className={`${css.stack} ${css.detailMain}`}>
          {s.permissions.track && active && (
            <CustomerTracking service={s} socket={socket} />
          )}
          {!worker&&<section className={css.panel}><h2>{s.worker.name}</h2><p>{s.category}{s.worker.verified?" · Verified worker":""}</p>{s.worker.rate!=null&&<p><strong>{new Intl.NumberFormat(locale,{style:"currency",currency:s.worker.currency||"INR"}).format(s.worker.rate)}</strong> / {s.worker.rateType||"Service"} <small>Listed rate; final service charge is agreed separately.</small></p>}{s.worker.rating!=null&&<p>{s.worker.rating.toFixed(1)} ★ ({s.worker.reviewCount} reviews)</p>}{s.worker.about&&<p>{s.worker.about}</p>}{s.worker.yearsExperience!=null&&<p>{s.worker.yearsExperience} years of experience</p>}<WorkerContactActions worker={{id:s.worker.id,name:s.worker.name,trade:s.category,locale,travel:s.travelAvailable,busy:active}} hasPhone={s.worker.hasPhone===true}/></section>}
          <details className={css.panel} open>
            <summary>
              <h2 style={{ display: "inline" }}>
                {worker ? "Customer request" : "Service details"}
              </h2>
            </summary>
            {!worker && (
              <div className={css.identity}>
                {imageSource(s.worker.photo) ? (
                  <Image
                    src={imageSource(s.worker.photo)!}
                    alt={s.worker.name}
                    width={48}
                    height={48}
                    unoptimized
                    className={css.avatar}
                  />
                ) : (
                  <span className={css.avatar}>
                    {s.worker.name.slice(0, 1)}
                  </span>
                )}
                <Link
                  href={`${localePrefix(locale)}/advertisers/${s.worker.id}`}
                  className={css.secondary}
                >
                  Worker profile &amp; contact
                </Link>
              </div>
            )}
            <p>
              <strong>{worker ? s.requester.name : s.worker.name}</strong> ·{" "}
              {s.category}
            </p>
            <p>{s.description}</p>
            <p className={css.small}>Contact source: {(s.contactSource||"HIRE").replaceAll("_"," ").toLowerCase()}</p>
            {Boolean(s.interactions?.length)&&<details><summary>Contact interaction history</summary><ul>{s.interactions!.map((event,index)=><li key={event.at+index}>{event.source==="CALL"?"Call initiated":event.source==="SHOW_NUMBER"?"Contact number requested":"Hire request submitted"} · {date(event.at)}</li>)}</ul></details>}
            <p>
              {s.locality}, {s.city}
            </p>
            {destination && (
              <>
                <h3>Service destination</h3>
                <p>{destination.address}</p>
                {destination.landmark && (
                  <p>Landmark: {destination.landmark}</p>
                )}
                {destination.instructions && <p>{destination.instructions}</p>}
                <div className={css.actions}>
                  <span>{destination.contactName}</span>
                  {worker &&
                    /^\+[1-9]\d{6,14}$/.test(destination.contactPhone) && (
                      <a
                        className={css.secondary}
                        href={"tel:" + destination.contactPhone}
                      >
                        <Phone size={15} />
                        Call customer
                      </a>
                    )}
                  {worker && active && (
                    <a className={css.secondary} href={"#service-navigation"}>
                      <Navigation size={15} />
                      Open Navigation
                    </a>
                  )}
                </div>
              </>
            )}
            {worker && s.status === "PENDING" && (
              <p className={css.notice}>
                The exact customer address, pin and contact details are shared
                only after acceptance.
              </p>
            )}
            {admin && (
              <p className={css.notice}>
                Operational view only. Private service addresses, live
                coordinates and completion codes are not available to
                administrators.
              </p>
            )}
          </details>
          {worker && s.permissions.share && (
            <section id="service-navigation">
              <CustomerTracking service={s} socket={socket} workerView />
            </section>
          )}
          {s.cancellation && (
            <section className={css.panel}>
              <h2>Service cancelled</h2>
              <p>
                Cancelled by {s.cancellation.by} · {date(s.cancellation.at)}
              </p>
              <p>{s.cancellation.reason}</p>
            </section>
          )}
          {s.status === "REJECTED" && (
            <section className={css.panel}>
              <h2>Request rejected</h2>
              <p>{s.rejectionReason || "Worker unavailable"}</p>
            </section>
          )}
          {s.status === "COMPLETED" && (
            <section className={css.panel}>
              <h2>Service Completed</h2>
              <p>{s.completedAt ? date(s.completedAt) : ""}</p>
              <p>Completion was confirmed using the customer’s service OTP.</p>
              {s.review.submitted && (
                <p className={css.success}>Review Submitted</p>
              )}
              {s.review.eligible && (
                <form className={css.stack} onSubmit={submitReview}>
                  <h3>Write a Review</h3>
                  <div className={css.rating} aria-label="Overall rating">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-label={`${value} stars`}
                        aria-pressed={stars >= value}
                        onClick={() => setStars(value)}
                        disabled={busy}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <label className={css.field}>
                    Review description
                    <textarea
                      required
                      minLength={10}
                      maxLength={2000}
                      value={review}
                      disabled={busy}
                      placeholder="Describe your experience with this worker"
                      onChange={(e) => setReview(e.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    className={css.primary}
                    disabled={busy || !stars}
                  >
                    Submit Review
                  </button>
                </form>
              )}
            </section>
          )}
          <section className={css.panel}>
            <h2>Service history</h2>
            <ol className={css.history}>
              {s.history.map((entry, i) => (
                <li key={entry.at + String(i)}>
                  {serviceLabel(entry.status)}
                  {entry.reason ? " · " + entry.reason : ""}
                  <time dateTime={entry.at}>{date(entry.at)}</time>
                </li>
              ))}
            </ol>
          </section>
          {(worker || admin) && (
            <section className={css.panel}>
              <InquiryActivity id={s.id} locale={locale} />
            </section>
          )}
        </div>
        <aside className={`${css.stack} ${css.detailActions}`}>
          <ServiceProgress service={s}/>
          {(s.permissions.accept ||
            s.permissions.reject ||
            s.permissions.progress ||
            canCancelService(s) ||
            s.permissions.changeMode) && (
            <section className={css.panel}>
              <h2>Service actions</h2>
              {s.status==="PENDING"&&s.permissions.reject&&!s.permissions.accept&&<p className={css.notice}>You are busy with another service. Verify its completion OTP before accepting this request.</p>}
              {s.permissions.accept && (
                <button
                  type="button"
                  className={css.primary}
                  disabled={busy}
                  onClick={() => setConfirm("accept")}
                >
                  Accept Request
                </button>
              )}
              {s.permissions.reject && (
                <button
                  type="button"
                  className={css.secondary}
                  disabled={busy}
                  onClick={() => setConfirm("reject")}
                >
                  Reject Request
                </button>
              )}
              {s.permissions.progress && s.status === "ACCEPTED" && (
                <button
                  type="button"
                  className={css.primary}
                  disabled={busy}
                  onClick={() => void act("en-route")}
                >
                  Mark as En Route
                </button>
              )}
              {s.permissions.progress &&
                ["ACCEPTED", "EN_ROUTE"].includes(s.status) && (
                  <button
                    type="button"
                    className={css.secondary}
                    disabled={busy}
                    onClick={() => void act("arrived")}
                  >
                    Mark as Arrived
                  </button>
                )}
              {s.permissions.changeMode && (
                <button
                  type="button"
                  className={css.secondary}
                  disabled={busy || (s.mode === "NORMAL" && !s.travelAvailable)}
                  onClick={() => setConfirm("mode")}
                >
                  {s.mode === "INSTANT"
                    ? "Agree to a normal request"
                    : "Choose instant service"}
                </button>
              )}
              {canCancelService(s) && (
                <button
                  type="button"
                  className={css.danger}
                  disabled={busy}
                  onClick={() => setConfirm("cancel")}
                >
                  Cancel Service
                </button>
              )}
            </section>
          )}
          {s.permissions.share && active && (
            <section className={css.panel}>
              <h2>Live location sharing</h2>
              <span
                className={css.badge}
                data-status={s.tracking?.status ?? "PAUSED"}
              >
                {s.tracking?.source!=="GPS"&&s.tracking?.status==="ACTIVE" ? "Selected starting location" : s.tracking?.status ?? "Paused"}
              </span>
              {s.tracking?.source!=="GPS"&&s.tracking?.status==="ACTIVE" ? <p className={css.notice}>Your selected starting location is shared with this customer. Start GPS sharing to update it as you travel.</p> : <WorkerSharing serviceId={s.id}/>}
              {s.tracking?.status === "ACTIVE" && (
                <button
                  type="button"
                  className={css.secondary}
                  disabled={busy}
                  onClick={() => void act("tracking/pause")}
                >
                  {s.tracking?.source!=="GPS" ? "Stop sharing selected location" : "Stop Location Sharing"}
                </button>
              )}
              <button
                type="button"
                className={css.primary}
                disabled={busy || !s.travelAvailable}
                onClick={() => {setOrigin(undefined);setConfirm("resume");}}
              >
                {s.tracking?.source!=="GPS" ? "Start live GPS sharing" : "Resume / authorize this device"}
              </button>
              <button type="button" className={css.secondary} disabled={busy||!s.travelAvailable} onClick={()=>{setOrigin(undefined);setConfirm("resume");}}>Edit starting pin</button>
              {!s.travelAvailable && (
                <p className={css.notice}>
                  Willing to Travel is off. You can still complete or cancel the
                  active service.
                </p>
              )}
            </section>
          )}
          {s.permissions.otp && active && (
            <section className={css.panel}>
              <h2>Service Completion Code</h2>
              <p>
                Share this OTP with your skilled worker only after the requested
                service has been completed.
              </p>
              {otp?.available && otp.code ? (
                <>
                  <output
                    className={css.otp}
                    aria-label="Service Completion OTP"
                  >
                    {otp.code}
                  </output>
                  <button type="button" className={css.secondary} onClick={()=>{if(!navigator.clipboard){setError("Copy is unavailable. Read the completion code from this screen.");return;}void navigator.clipboard.writeText(otp.code!).catch(()=>setError("Copy is unavailable. Read the completion code from this screen."));}}>Copy Code</button>
                  <small className={css.small}>
                    Expires {date(otp.expiresAt)}
                  </small>
                </>
              ) : otp && !otp.available ? (
                <p className={css.notice}>
                  This code is expired or locked. Regenerate after the cooldown.
                </p>
              ) : null}
              <button
                type="button"
                className={css.secondary}
                disabled={busy}
                onClick={() => void reveal()}
              >
                {otp?.available ? "Refresh completion code" : "Reveal Completion OTP"}
              </button>
              {otp && !otp.available && (
                <button
                  type="button"
                  className={css.secondary}
                  disabled={
                    busy ||
                    Boolean(
                      otp.lockedUntil &&
                      new Date(otp.lockedUntil).valueOf() > Date.now(),
                    )
                  }
                  onClick={() => void reveal(true)}
                >
                  Regenerate Completion OTP
                </button>
              )}
            </section>
          )}
          {s.permissions.complete && active && (
            <form
              className={css.panel}
              onSubmit={(e) => {
                e.preventDefault();
                void act("complete", { code });
              }}
            >
              <h2>Complete service</h2>
              <p>
                Ask the customer for their six-digit completion OTP only after
                completing the work.
              </p>
              <label className={css.field}>
                Completion OTP
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  disabled={busy}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
              </label>
              <button
                type="submit"
                className={css.primary}
                disabled={busy || code.length !== 6}
              >
                Verify OTP &amp; Complete
              </button>
            </form>
          )}
        </aside>
      </div>
      {!worker&&!admin&&<WorkerRecommendations service={s} locale={locale}/>}
      </>}
      <Dialog
        open={Boolean(confirm)}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        fullWidth
        maxWidth={confirm==="accept"?"md":"sm"}
        PaperProps={{ className: css.modal + (confirm === "accept" ? " " + css.addressAcceptance : "") }}
        aria-labelledby="service-action-title"
      >
        <header className={css.modalHead}>
          <h2 id="service-action-title">
            {confirm === "accept"
              ? "Accept service request"
              : confirm === "resume"
                ? "Resume location sharing"
                : confirm === "mode"
                  ? "Confirm service type"
                  : confirm === "reject"
                    ? "Reject service request"
                    : "Cancel service"}
          </h2>
          <button
            type="button"
            className={css.close}
            aria-label="Close confirmation"
            disabled={busy}
            onClick={() => setConfirm(null)}
          >
            <X />
          </button>
        </header>
        <form className={css.form} onSubmit={confirmAction}>
          {(confirm === "cancel" || confirm === "reject") && (
            <>
              <div className={css.field}>
                <label htmlFor={"service-reason-" + s.id}>Reason *</label>
                <select
                  id={"service-reason-" + s.id}
                  name="reason"
                  required
                  disabled={busy}
                >
                  <option value="">Select a reason</option>
                  {[
                    "Service no longer required",
                    "Worker unavailable",
                    "Taking too long",
                    "Incorrect service details",
                    "Unable to reach the location",
                    "Other",
                  ].map((reason) => (
                    <option key={reason}>{reason}</option>
                  ))}
                </select>
              </div>
              <label className={css.field}>
                Additional comments
                <textarea
                  name="comment"
                  maxLength={700}
                  disabled={busy}
                  placeholder="Optional details"
                />
              </label>
            </>
          )}
          {confirm==="accept"&&<WorkerAcceptanceLocation serviceId={s.id} disabled={busy} onChange={value=>{setAcceptanceLocation(value);setError("")}}/>}
          {confirm === "resume" &&
            s.mode === "INSTANT" && (
              <>
                <p>
                  Share your current location only with this customer while this
                  service is active. You can stop sharing independently of your
                  profile setting.
                </p>
                <TrackingOriginEditor serviceId={s.id} value={origin} onChange={setOrigin} disabled={busy}/>
                <label className={css.check}>
                  <input
                    type="checkbox"
                    name="consent"
                    required
                    disabled={busy}
                  />
                  I agree to share live location for this active service and
                  authorize this device. A previous publishing device will be
                  revoked.
                </label>
                <p className={css.small}>
                  Your browser will request GPS permission. If permission is
                  denied, your selected starting location remains unchanged.
                </p>
              </>
            )}
          {confirm === "mode" && (
            <>
              <p>
                {s.mode === "INSTANT"
                  ? "I agree to change this pending request to normal service, without live tracking."
                  : "I confirm the destination pin below and agree to share the service address with the assigned worker."}
              </p>
              {s.mode === "NORMAL" && (
                <div className={css.fields}>
                  <label className={css.field}>
                    Destination latitude *
                    <input
                      name="latitude"
                      type="number"
                      min={-90}
                      max={90}
                      step="any"
                      required
                      defaultValue={destination?.latitude ?? ""}
                    />
                  </label>
                  <label className={css.field}>
                    Destination longitude *
                    <input
                      name="longitude"
                      type="number"
                      min={-180}
                      max={180}
                      step="any"
                      required
                      defaultValue={destination?.longitude ?? ""}
                    />
                  </label>
                </div>
              )}
              <label className={css.check}>
                <input type="checkbox" required />I agree to this service type
                and address-sharing choice.
              </label>
            </>
          )}
          {error && (
            <p className={css.error} role="alert">
              {error}
            </p>
          )}
          <div className={css.actions}>
            <button
              className={confirm === "cancel" ? css.danger : css.primary}
              type="submit"
              disabled={busy||(confirm==="accept"&&!acceptanceLocation)}
            >
              {busy
                ? "Please wait…"
                : confirm === "accept"
                  ? "Use my location"
                  : confirm === "resume"
                    ? origin && !origin.fix ? "Use this location" : "Authorize GPS sharing"
                    : "Confirm"}
            </button>
            <button
              className={css.secondary}
              type="button"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              Go back
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
