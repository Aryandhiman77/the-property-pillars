"use client";

import {LoadingRows} from "@/components/ui/loading-skeleton";
import {FieldHelp} from "@/components/ui/field-help";

import {MaterialInput, MaterialSelect} from "@/components/ui/material-fields";

import {useEffect, useId, useRef, useState, type FormEvent} from "react";
import {LockKeyhole, LocateFixed, MapPin, ArrowUpRight} from "lucide-react";
import {googleMapsCoordinates, googleMapsPinUrl, LocationAccuracyError, preciseLocation} from "@/features/location/precise-location";
import {FreeWorkPinEditor, type WorkLocationPoint} from "@/features/profiles/free-work-pin-editor";
import {GoogleWorkMap} from "@/features/profiles/google-work-map";
import {ApiClientError, apiRequest} from "@/lib/api/client";
import {Button} from "@/components/ui/button";
import {PhoneInput, formPhone} from "@/components/ui/phone-input";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {leadVisitorTypes, type LeadVisitorType} from "@the-property-pillar/contracts";
import {useMobilePrompt, VisitorOptions} from "@/features/auth/mobile-auth";
import styles from "./property-map.module.css";

export type MapPinValue = {latitude: number; longitude: number; sourceUrl?: string};

export function MapFrame({pin}: {pin: MapPinValue}) {
  const {latitude, longitude} = pin;
  const clip = (value: number, max: number) => Math.max(-max, Math.min(max, value));
  const bbox = [clip(longitude - .005, 180), clip(latitude - .003, 90), clip(longitude + .005, 180), clip(latitude + .003, 90)].join(",");
  const src = "https://www.openstreetmap.org/export/embed.html?" + new URLSearchParams({bbox, layer: "mapnik", marker: latitude + "," + longitude});
  return <iframe className={styles.frame} title="Property location map" src={src} referrerPolicy="no-referrer" loading="lazy" />;
}

export function MapPinInput({value, error, onChange, label = "Property map", compact = false}: {value: MapPinValue | null; error?: string; onChange: (pin: MapPinValue | null) => void; label?: string; compact?: boolean}) {
  const [link, setLink] = useState(value?.sourceUrl ?? "");
  const [preview, setPreview] = useState<MapPinValue | null>(value);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [editing, setEditing] = useState<WorkLocationPoint | null>(null);
  const locationRequest = useRef<AbortController | null>(null);
  const request = useRef(0);
  const linkId = useId();
  useEffect(() => () => {request.current++;locationRequest.current?.abort();}, []);
  const latitude=value?.latitude, longitude=value?.longitude, sourceUrl=value?.sourceUrl;
  useEffect(()=>{
    request.current++;
    locationRequest.current?.abort();
    setLocating(false);
    setLoading(false);
    setEditing(null);
    const pin=latitude!=null&&longitude!=null?{latitude,longitude,sourceUrl}:null;
    setPreview(pin);
    setLink(sourceUrl||(pin?"https://maps.google.com/?q="+pin.latitude+","+pin.longitude:""));
  },[latitude,longitude,sourceUrl]);
  async function locate() {
    locationRequest.current?.abort();
    const controller = new AbortController();locationRequest.current=controller;
    const current = ++request.current;
    setLocating(true);setMessage("");setEditing(null);
    try {
      const point=await preciseLocation({signal:controller.signal});
      if (current !== request.current) return;
      const pin = {latitude:point.latitude,longitude:point.longitude,sourceUrl:googleMapsPinUrl(point)};
      setLink(pin.sourceUrl);setPreview(pin);setEditing(point);
    } catch (failure) {
      if (current !== request.current) return;
      if (failure instanceof LocationAccuracyError) {
        setEditing(failure.candidate);
        setMessage("");
      } else if (!controller.signal.aborted) setMessage(failure instanceof Error?failure.message:"Could not get your location. Try again or paste a map link.");
    } finally {if(current===request.current)setLocating(false);}
  }
  async function resolve() {
    const coordinates=googleMapsCoordinates(link);
    if(coordinates){setPreview(coordinates);setEditing(coordinates);setMessage("");return;}
    locationRequest.current?.abort();
    const controller=new AbortController();locationRequest.current=controller;
    const current=++request.current;
    setLoading(true);
    setMessage("");setEditing(null);
    try {
      const pin = await apiRequest<MapPinValue>("/workspace/property-map/resolve", {method: "POST", body: {url: link},signal:controller.signal});
      if(current===request.current){setPreview(pin);setEditing(pin);}
    } catch {if(current===request.current&&!controller.signal.aborted)setMessage("Could not open this map link. Paste a pin link with coordinates or use your location.");}
    finally {if(current===request.current)setLoading(false);}
  }
  function selectPin(point:WorkLocationPoint) {
    const pin={latitude:point.latitude,longitude:point.longitude,sourceUrl:googleMapsPinUrl(point)};
    setLink(pin.sourceUrl);setPreview(pin);setEditing(null);setMessage("");onChange(pin);
  }
  function cancelEdit() {
    setEditing(null);setPreview(value);setLink(value?.sourceUrl||(value?googleMapsPinUrl(value):""));setMessage("");
  }
  function confirm() {
    if(!preview){setMessage("Preview a valid Maps link first.");return;}
    onChange(preview); setMessage("");
  }
  function finishLink() {
    if(!compact||loading||locating)return;
    if(!link.trim()){setPreview(null);setEditing(null);setMessage("");if(value)onChange(null);return;}
    if(link!==value?.sourceUrl)void resolve();
  }
  return <fieldset className={styles.pinInput}>
    <legend>{label} <FieldHelp label={label}>“Use my location” waits for a fresh accurate reading, using the same system as profile addresses. Check the map and tap the correct spot or drag the pin, then choose “Use this location”. A rough device reading is only a starting point for manual adjustment. Changing address text does not move the saved pin.</FieldHelp></legend>
    <div className={styles.linkField}><label htmlFor={linkId}><span>Map link <FieldHelp label="Map link">Paste a Google Maps or OpenStreetMap pin link, or choose “Use my location” to generate a Google Maps link. {compact?"Leave the field or press Enter to open the pin.":"Choose Preview link pin to open it."} Adjust the marker if needed and choose “Use this location” to confirm it.</FieldHelp></span></label><MaterialInput id={linkId} type="url" value={link} disabled={loading||locating} placeholder="Google Maps or OpenStreetMap pin link" onBlur={event=>{if(!(event.relatedTarget instanceof Element&&event.relatedTarget.closest('[data-device-locate]')))finishLink();}} onKeyDown={event=>{if(compact&&event.key==="Enter"){event.preventDefault();finishLink();}}} onChange={(event) => {request.current++;locationRequest.current?.abort();setLink(event.target.value);setPreview(null);setEditing(null);}} endAdornment={<button data-device-locate className={styles.locateButton} type="button" disabled={loading||locating} onClick={()=>void locate()}><LocateFixed size={18} aria-hidden="true"/>{locating?"Locating…":"Use my location"}</button>} /></div>
    {!compact&&<Button type="button" variant="outline" disabled={!link.trim() || loading||locating} onClick={() => void resolve()}>{loading ? "Finding pin…" : "Preview link pin"}</Button>}
    {!compact&&<div className={styles.actions}>
      {!editing && <Button type="button" variant="outline" disabled={loading||locating||!preview} onClick={confirm}>Use this pin</Button>}
      {value && <Button type="button" variant="outline" onClick={() => {onChange(null); setPreview(null); setLink("");}}>Remove pin</Button>}
    </div>}
    {(message || error) && <small className={styles.error} role="alert">{message || error}</small>}
    {editing ? <FreeWorkPinEditor key={`${editing.latitude},${editing.longitude},${editing.accuracy}`} label={label} point={editing} showAccuracy={false} onSelect={selectPin} onClose={cancelEdit}/> : preview && <GoogleWorkMap label={label} showTitle={!compact} point={preview} onEdit={()=>setEditing(preview)}/>}
    {value && <small>Map location saved.</small>}
  </fieldset>;
}

export function PropertyMap({id}: {id: string}) {
  const auth = useMarketplaceAuth();
  const signedIn = Boolean(auth?.session);
  return <section className={styles.map} aria-label="Property location">
    <h2><MapPin aria-hidden="true" size={21} /> Property location</h2>
    {auth?.state === "loading" ? <p role="status">Checking map access…</p>
      : auth?.state === "error" ? <><p role="status">Map access could not be checked.</p><Button type="button" variant="outline" onClick={() => void auth.refresh()}>Retry</Button></>
        : <MapAccess key={`${id}:${signedIn}`} id={id} signedIn={signedIn} refreshAuth={auth?.refresh} />}
  </section>;
}

function MapAccess({id, signedIn, refreshAuth}: {id: string; signedIn: boolean; refreshAuth?: () => Promise<void>}) {
  const path = "/public/properties/" + encodeURIComponent(id) + "/map";
  const [pin, setPin] = useState<MapPinValue | null>(null);
  const [status, setStatus] = useState<"loading" | "locked" | "unavailable" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mobile = useMobilePrompt();
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<MapPinValue>(path, {signal: controller.signal}).then((data) => {if (!controller.signal.aborted) setPin(data);}, (error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiClientError && error.status === 403 && !signedIn) setStatus("locked");
      else if (error instanceof ApiClientError && error.status === 404) setStatus("unavailable");
      else setStatus("error");
    });
    return () => controller.abort();
  }, [path, retry, signedIn]);
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const fullName = String(data.get("fullName") ?? "").trim();
    const phone = formPhone(data);
    const visitorType = data.get("visitorType") as LeadVisitorType;
    const consent = data.has("consent");
    const invalid: Record<string, string> = {};
    if (fullName.length < 2) invalid.fullName = "Enter your full name.";
    if (!/^\+[\d\s().-]{7,25}$/.test(phone)) invalid.phone = "Enter your mobile number with the country code.";
    if (!leadVisitorTypes.includes(visitorType)) invalid.visitorType = "Choose an option.";
    if (!consent) invalid.consent = "Confirm that your details can be shared with the property poster.";
    setErrors(invalid);
    if (Object.keys(invalid).length) return;
    setBusy(true);
    try {
      if (!verified) {
        if (!await mobile.verify({scope: "map:" + id, identity: {fullName, phone, visitorType}})) return;
        setVerified(true);
      }
      setPin(await apiRequest<MapPinValue>(path + "/unlock", {method: "POST", body: {consent}}));
      void refreshAuth?.();
    }
    catch (failure) {
      setErrors(failure instanceof ApiClientError && Object.keys(failure.fieldErrors).length ? failure.fieldErrors :
        {general: failure instanceof Error ? failure.message : "The map could not be unlocked."});
    } finally {setBusy(false);}
  }
  const fieldError = (name: string) => errors[name] && <small id={"map-" + name} role="alert" className={styles.error}>{errors[name]}</small>;
  if (pin) return <><MapFrame pin={pin} /><a href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(pin.latitude + "," + pin.longitude)} target="_blank" rel="noopener noreferrer">Open in Google Maps <ArrowUpRight size={15} aria-hidden="true" /></a></>;
  if (status === "loading") return <LoadingRows label="Loading property map" count={2}/>;
  if (status === "unavailable") return <p role="status">This property map is unavailable.</p>;
  if (status === "error" || signedIn) return <><p role="status">Could not load the property map.</p><Button type="button" variant="outline" onClick={() => {
    if (signedIn && refreshAuth) void refreshAuth();
    else {setStatus("loading"); setRetry((value) => value + 1);}
  }}>Retry map</Button></>;
  return <><div className={styles.locked}><LockKeyhole aria-hidden="true" size={29} /><strong>Exact location locked</strong></div>
      {!open ? <Button type="button" onClick={() => setOpen(true)}>Unlock map</Button> : <form onSubmit={unlock} noValidate className={styles.form}>
        <div className={styles.field}><label htmlFor="map-lead-name">Full name</label><MaterialInput id="map-lead-name" name="fullName" autoComplete="name" maxLength={100} required aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "map-fullName" : undefined} />{fieldError("fullName")}</div>
        <div className={styles.field}><label htmlFor="map-lead-phone">Mobile number</label><PhoneInput id="map-lead-phone" name="phone" required placeholder="Mobile number" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "map-phone" : undefined} />{fieldError("phone")}</div>
        <label>Which best describes you?<MaterialSelect name="visitorType" defaultValue="" required aria-invalid={!!errors.visitorType} aria-describedby={errors.visitorType ? "map-visitorType" : undefined}>
          <VisitorOptions /></MaterialSelect>{fieldError("visitorType")}</label>
        <div><label><MaterialInput type="checkbox" name="consent" required aria-describedby={errors.consent ? "map-consent" : undefined} /> Share my details with this property’s poster.</label>{fieldError("consent")}</div>
        {fieldError("general")}
        <Button type="submit" disabled={busy}>{busy ? "Unlocking…" : "Submit and unlock map"}</Button>
      </form>}{mobile.dialog}</>;
}
