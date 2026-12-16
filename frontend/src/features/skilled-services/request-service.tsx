"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Dialog from "@mui/material/Dialog";
import { X, Zap, LocateFixed } from "lucide-react";
import {
  localePrefix,
  skilledServiceCustomerRoles,
  type SkilledService,
  type WorkerContactSource,
} from "@the-property-pillar/contracts";
import { useMarketplaceAuth } from "@/features/auth/marketplace-session";
import { loginHref, openMarketplaceLogin } from "@/features/auth/login-return";
import { apiRequest } from "@/lib/api/client";
import { ServiceMap } from "./service-map";
import { currentFix } from "./realtime";
import {ServiceGpsError,type ServiceFix,type GpsPolicy} from "./gps";
import {useSiteLocation} from "@/features/location/site-location";
import css from "./services.module.css";
export type Capabilities = { serviceAvailable: boolean; instantAvailable: boolean } & GpsPolicy;
let capabilitiesCache:
  { expires: number; request: Promise<Capabilities> } | undefined;
export function capabilities() {
  if (!capabilitiesCache || capabilitiesCache.expires < Date.now())
    capabilitiesCache = {
      expires: Date.now() + 30000,
      request: apiRequest<Capabilities>(
        "/skilled-worker-services/capabilities",
      ).catch((error) => {
        capabilitiesCache = undefined;
        throw error;
      }),
    };
  return capabilitiesCache.request;
}
export function InstantWorkerService({
  workerId,
  name,
  category,
  travel,
  busy = false,
  compact = false,
  availability,
  locale,
}: {
  workerId: string;
  name: string;
  category: string;
  travel: boolean;
  busy?: boolean;
  compact?: boolean;
  availability?: string | null;
  locale: string;
}) {
  const auth = useMarketplaceAuth(),
    session = auth?.session,
    [open, setOpen] = useState(false),
    [caps, setCaps] = useState<Capabilities>();
  useEffect(() => {
    let mounted = true;
    void capabilities()
      .then((value) => {
        if (mounted) setCaps(value);
      })
      .catch(() => {
        if (mounted)
          setCaps({ serviceAvailable: false, instantAvailable: false });
      });
    return () => {
      mounted = false;
    };
  }, []);
  if (!travel) return null;
  const eligible = Boolean(
    session &&
    skilledServiceCustomerRoles.some((role) => role === session.role),
  );
  return (
    <section className={css.instant}>
      <span
        className={css.badge}
        data-status={
          busy
            ? "PENDING"
            : caps?.instantAvailable && availability === "Available Now"
              ? "COMPLETED"
              : "PAUSED"
        }
      >
        <Zap size={13} />
        {busy
          ? "Busy"
          : caps?.instantAvailable && availability === "Available Now"
            ? "Instant Service Available"
            : availability && availability !== "Available Now"
              ? availability
              : "Travel eligible"}
      </span>
      {!compact && (
        <p>
          Request this skilled worker for on-site service. Track their arrival
          in real time once your request is accepted.
        </p>
      )}
      <p className={css.small}>
        {busy
          ? "This worker will be available after the active service."
          : "Arrival time available after acceptance."}
      </p>
      {eligible ? (
        <button
          type="button"
          className={css.primary}
          disabled={busy}
          onClick={() => setOpen(true)}
        >
          Request Service
        </button>
      ) : !session ? (
        <Link
          className={css.primary}
          href={loginHref(
            locale,
            typeof window === "undefined"
              ? `${localePrefix(locale)}/advertisers/${workerId}`
              : window.location.pathname,
          )}
          onClick={openMarketplaceLogin}
        >
          Sign in to Request Service
        </Link>
      ) : null}
      {open && caps ? (
        <ServiceRequestDialog
          workerId={workerId}
          name={name}
          category={category}
          locale={locale}
          caps={{
            ...caps,
            instantAvailable:
              caps.instantAvailable &&
              availability === "Available Now" &&
              !busy,
          }}
          contactName={session?.name ?? ""}
          close={() => setOpen(false)}
        />
      ) : open ? (
        <p role="status">
          Loading service availability…{" "}
          <button
            type="button"
            className={css.secondary}
            onClick={() => setOpen(false)}
          >
            Close
          </button>
        </p>
      ) : null}
    </section>
  );
}
export function ServiceRequestDialog({
  workerId,
  name,
  category,
  locale,
  caps,
  contactName,
  close,
  source="HIRE",onCreated,
}: {
  workerId: string;
  name: string;
  category: string;
  locale: string;
  caps: Capabilities;
  contactName: string;
  close: () => void;
  source?:WorkerContactSource;onCreated?:(result:{service:SkilledService;phone?:string})=>void;
}) {
  const {place,selectPlace}=useSiteLocation();
  const [deviceLocation,setDeviceLocation]=useState<ServiceFix>(),[destinationSource,setDestinationSource]=useState<"GPS"|"MANUAL">("MANUAL"),[remember,setRemember]=useState(false),[accountPhone,setAccountPhone]=useState("");
  const gpsController=useRef<AbortController|null>(null);
  useEffect(()=>{const controller=new AbortController();void apiRequest<{phone:string|null}>("/account/profile",{signal:controller.signal}).then(value=>setAccountPhone(value.phone??"")).catch(()=>{});return()=>{controller.abort();gpsController.current?.abort();};},[]);
  const [mode, setMode] = useState<"INSTANT" | "NORMAL">(
      caps.instantAvailable ? "INSTANT" : "NORMAL",
    ),
    [pin, setPin] = useState<{ latitude: number; longitude: number }>(),
    [confirmed, setConfirmed] = useState(false),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [locating, setLocating] = useState(false),
    [error, setError] = useState(""),
    [created, setCreated] = useState<SkilledService>();
  const key = useRef(crypto.randomUUID()),
    submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = new FormData(event.currentTarget);
    setError("");
    if (!confirmed || !consent || mode === "INSTANT" && (!pin || !deviceLocation)) {
      setError(
        mode === "INSTANT" && !deviceLocation ? "Obtain a fresh GPS fix using your current location, or choose a normal enquiry. Then confirm the destination and address-sharing consent." : "Confirm the destination, then consent to share the address with the assigned worker.",
      );
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const request={
            workerId,idempotencyKey:key.current,mode,contactSource:source,
            workType:String(form.get("workType")),description:String(form.get("description")),
            contactName:String(form.get("contactName")),contactPhone:String(form.get("contactPhone")),
            destinationAddress:String(form.get("destinationAddress")),city:String(form.get("city")),locality:String(form.get("locality")),
            landmark:String(form.get("landmark")??""),instructions:String(form.get("instructions")??""),
            ...(pin??{}),destinationConfirmed:confirmed,shareAddressConsent:consent,destinationSource,deviceLocation,rememberLocation:remember,
      };
      if(onCreated){
        const result=await apiRequest<{service:SkilledService;phone?:string}>("/skilled-worker-services/contact",{method:"POST",body:{workerId,source,idempotencyKey:key.current,request}});
        if(remember&&deviceLocation&&place?.source!=="MANUAL")selectPlace({...place,area:place?.area??"",city:String(form.get("city")),state:place?.state??"",latitude:deviceLocation.latitude,longitude:deviceLocation.longitude,accuracy:deviceLocation.accuracy,source:"GPS",updatedAt:deviceLocation.deviceAt});
        onCreated(result);return;
      }
      setCreated(await apiRequest<SkilledService>("/skilled-worker-services", {
          method: "POST",
          body: {...request,
            workerId,
            idempotencyKey: key.current,
            mode,
            workType: String(form.get("workType")),
            description: String(form.get("description")),
            contactName: String(form.get("contactName")),
            contactPhone: String(form.get("contactPhone")),
            destinationAddress: String(form.get("destinationAddress")),
            city: String(form.get("city")),
            locality: String(form.get("locality")),
            landmark: String(form.get("landmark")),
            instructions: String(form.get("instructions")),
            ...(pin ?? {}),
            destinationConfirmed: confirmed,
            shareAddressConsent: consent,
          },
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send your request.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) close();
      }}
      fullWidth
      maxWidth="md"
      PaperProps={{ className: css.modal }}
      aria-labelledby="request-worker-title"
    >
      <header className={css.modalHead}>
        <div>
          <h2 id="request-worker-title">Confirm your service location</h2>
          <p className={css.muted}>
            {name} · {category}
          </p>
        </div>
        <button
          className={css.close}
          type="button"
          aria-label="Close service request"
          disabled={busy}
          onClick={close}
        >
          <X size={22} />
        </button>
      </header>
      {created ? (
        <div className={css.form}>
          <p className={css.success} role="status">
            Your service request was sent. You can follow it in My Service
            Requests.
          </p>
          <Link
            className={css.primary}
            href={`${localePrefix(locale)}/dashboard?view=skilled-services&service=${created.id}`}
          >
            View service request
          </Link>
        </div>
      ) : (
        <form className={css.form} onSubmit={submit}>
          <p className={css.notice}>{source==="SHOW_NUMBER"?"Showing this worker's contact number will also send a service enquiry.":source==="CALL"?"Calling this worker will also send a service enquiry.":"Your confirmed details will be sent to this worker as a service enquiry."} Your destination is shared only with the assigned worker when authorized.</p>
          {!caps.serviceAvailable && (
            <p className={css.error} role="alert">
              Service completion is not configured yet. You can still use the
              regular enquiry option on this profile.
            </p>
          )}
          {!caps.instantAvailable && (
            <p className={css.notice}>
              Instant tracking is currently unavailable. A normal service
              request does not activate live GPS sharing.
            </p>
          )}
          <fieldset className={css.modes}>
            <legend>Service type</legend>
            <label>
              <input
                type="radio"
                name="mode"
                value="INSTANT"
                checked={mode === "INSTANT"}
                disabled={!caps.instantAvailable || busy}
                onChange={() => setMode("INSTANT")}
              />
              Instant service
            </label>
            <label>
              <input
                type="radio"
                name="mode"
                value="NORMAL"
                checked={mode === "NORMAL"}
                disabled={busy}
                onChange={() => setMode("NORMAL")}
              />
              Normal service request
            </label>
          </fieldset>
          <div className={css.fields}>
            <label className={css.field}>
              Required service *
              <input
                name="workType"
                required
                minLength={3}
                maxLength={150}
                placeholder="e.g. Repair a leaking kitchen tap"
                disabled={busy}
              />
            </label>
            <label className={css.field} hidden={Boolean(contactName)}>
              Contact name *
              <input
                name="contactName"
                autoComplete="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={contactName}
                disabled={busy}
              />
            </label>
            <label className={css.field} hidden={Boolean(accountPhone)}>
              Contact number *
              <input
                name="contactPhone"
                type="tel"
                autoComplete="tel"
                required
                maxLength={30}
                placeholder="e.g. +91 98765 43210"
                key={accountPhone} defaultValue={accountPhone}
                disabled={busy}
              />
            </label>
            <label className={css.field}>
              City *
              <input
                name="city"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Ambala"
                defaultValue={place?.city}
                disabled={busy}
              />
            </label>
            <label className={css.field}>
              Locality *
              <input
                name="locality"
                required
                minLength={2}
                maxLength={200}
                placeholder="e.g. Model Town"
                defaultValue={place?.area}
                disabled={busy}
              />
            </label>
            <label className={css.field}>
              Landmark
              <input
                name="landmark"
                maxLength={300}
                placeholder="e.g. Near the community centre"
                disabled={busy}
              />
            </label>
            <label className={`${css.field} ${css.wide}`}>
              Service address *
              <textarea
                name="destinationAddress"
                required
                minLength={8}
                maxLength={1000}
                placeholder="House or building number, street and complete service address"
                disabled={busy}
              />
            </label>
            <label className={`${css.field} ${css.wide}`}>
              Service description *
              <textarea
                name="description"
                required
                minLength={10}
                maxLength={4000}
                placeholder="Describe the work, issue and any access requirements"
                disabled={busy}
              />
            </label>
            <label className={`${css.field} ${css.wide}`}>
              Additional instructions
              <textarea
                name="instructions"
                maxLength={1500}
                placeholder="Optional instructions for your worker"
                disabled={busy}
              />
            </label>
          </div>
          <div className={css.actions}>
            <strong>
              Service destination {mode === "INSTANT" ? "*" : "(optional pin)"}
            </strong>
            <button
              className={css.secondary}
              type="button"
              disabled={locating || busy}
              onClick={async () => {
                setLocating(true);
                setError("");
                try {
                  gpsController.current?.abort();gpsController.current=new AbortController();
                  const fix = await currentFix(caps,gpsController.current.signal);
                  setDeviceLocation(fix);setDestinationSource("GPS");
                  setPin({ latitude: fix.latitude, longitude: fix.longitude });
                  setConfirmed(false);
                } catch (e) {
                  setDeviceLocation(undefined);
                  setRemember(false);
                  if(e instanceof ServiceGpsError&&e.candidate){setPin(e.candidate);setDestinationSource("MANUAL");setConfirmed(false);}
                  setError(
                    e instanceof Error ? e.message : "Location unavailable.",
                  );
                } finally {
                  setLocating(false);
                }
              }}
            >
              <LocateFixed size={16} />
              {locating ? "Locating…" : "Use my current location"}
            </button>
          </div>
          <p className={css.muted}>
            {deviceLocation?`Device accuracy: ±${Math.ceil(deviceLocation.accuracy)} m. `:"Instant service requires a fresh device GPS observation. "}You can adjust the destination pin; an adjusted pin is a user-selected destination, not a verified GPS observation.
          </p>
          <ServiceMap
            destination={pin}
            onSelect={(value) => {
              setPin(value);
              setDestinationSource("MANUAL");
              setConfirmed(false);
            }}
          />
          <details><summary>Enter destination coordinates manually</summary><ManualPin
            pin={pin}
            disabled={busy}
            change={(value) => {
              setPin(value);
              setDestinationSource("MANUAL");
              setConfirmed(false);
            }}
          /></details>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={mode==="INSTANT"&&!pin || busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I confirm the service address and {pin?"selected destination pin":"manually entered destination"}.
          </label>
          <label className={css.check}><input type="checkbox" checked={remember} disabled={!deviceLocation||busy} onChange={event=>setRemember(event.target.checked)}/>Remember this device location privately for future nearby discovery. My permanent address will stay unchanged.</label>
          <label className={css.check}>
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I agree to share this service address and destination with this
            assigned worker for this request.
          </label>
          {error && (
            <p className={css.error} role="alert">
              {error}
            </p>
          )}
          <div className={css.actions}>
            <button
              type="submit"
              className={css.primary}
              disabled={busy || !caps.serviceAvailable}
            >
              {busy ? "Sending request…" : "Send Service Request"}
            </button>
            <button
              type="button"
              className={css.secondary}
              onClick={close}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
function ManualPin({
  pin,
  disabled,
  change,
}: {
  pin?: { latitude: number; longitude: number };
  disabled: boolean;
  change: (pin: { latitude: number; longitude: number } | undefined) => void;
}) {
  const [latitude, setLatitude] = useState(pin ? String(pin.latitude) : ""),
    [longitude, setLongitude] = useState(pin ? String(pin.longitude) : "");
  useEffect(() => {
    if (pin) {
      setLatitude(String(pin.latitude));
      setLongitude(String(pin.longitude));
    }
  }, [pin]);
  function update(field: "latitude" | "longitude", value: string) {
    const lat = field === "latitude" ? value : latitude,
      lon = field === "longitude" ? value : longitude;
    if (field === "latitude") setLatitude(value);
    else setLongitude(value);
    change(
      lat !== "" &&
        lon !== "" &&
        Number.isFinite(Number(lat)) &&
        Number.isFinite(Number(lon))
        ? { latitude: Number(lat), longitude: Number(lon) }
        : undefined,
    );
  }
  return (
    <div className={css.fields}>
      {(["latitude", "longitude"] as const).map((field) => (
        <label className={css.field} key={field}>
          {field === "latitude" ? "Latitude" : "Longitude"}
          <input
            type="number"
            step="any"
            min={field === "latitude" ? -90 : -180}
            max={field === "latitude" ? 90 : 180}
            value={field === "latitude" ? latitude : longitude}
            onChange={(e) => update(field, e.target.value)}
            disabled={disabled}
            placeholder={
              field === "latitude" ? "Service latitude" : "Service longitude"
            }
          />
        </label>
      ))}
    </div>
  );
}
