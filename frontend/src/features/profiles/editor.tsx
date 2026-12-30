"use client";

import {MaterialInput} from "@/components/ui/material-fields";
import {AccountStepContext} from "./account-step";
import MuiButton from "@mui/material/Button";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {Building2, Globe, LoaderCircle, LocateFixed, MapPin, Search, ShieldCheck, UserRound} from "lucide-react";
import {BuilderMarkets} from "./builder-markets";
import {WorkerMap,WorkerRate} from "./worker-fields";
import type {WorkLocationPoint} from "./free-work-pin-editor";
import {FieldHelp} from "@/components/ui/field-help";
import toast from "react-hot-toast";
import { normalizeProfileUrl, profileFieldRequired, profileFieldVisible, roleSections } from "@the-property-pillar/contracts";
import {ProfessionalServicesManager} from "./professional-services";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import {splitFieldErrors} from "@/lib/form-validation";
import {completionTarget, focusProfileField, profileFieldId, profileSteps} from "./completion-navigation";
import { LoadingRows } from "@/components/ui/loading-skeleton";
import {
  ProfileInput,
  type Completion,
  type Profile,
  type ProfileAsset,
  type Values,
  type Option,
} from "./controls";
import styles from "./profiles.module.css";
import {profileCompletionEvent} from "./completion-state";
import {googleMapsPinUrl, LocationAccuracyError, preciseLocation, type PreciseLocation} from "@/features/location/precise-location";

function ProgressRail({completion, jump, busy = false}: {completion: Completion; jump: (group: string,label: string) => void; busy?: boolean}) {
  return (
      <aside className={styles.progressRail} aria-label="Profile progress">
        <header><h3>Profile completion</h3><strong>{completion.percentage}%</strong></header>
        <progress max={100} value={completion.percentage} aria-label="Saved profile completion" />
        {completion.incompleteSections.length ? <><h4>Still to complete</h4>
          {completion.incompleteSections.map(group => <div key={group.key}>
            <strong>{group.key}</strong>
            <ul>{group.missing.map(label => <li key={label}><button type="button" disabled={busy} onClick={() => jump(group.key, label)}>{label}<span aria-hidden="true"> ↗</span></button></li>)}</ul>
          </div>)}</> : <p>All required fields are complete.</p>}
      </aside>
  );
}

type ProfileTarget = {group: string; label: string};
export function ProfileOverview({open,children}: {open: (target?: ProfileTarget) => void; children: React.ReactNode}) {
  const [value, set] = useState<Completion>(),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    apiRequest<Completion>("/profiles/completion", { signal: c.signal })
      .then(set)
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, []);
  return (
    <div className={styles.profileLayout}><div className={styles.profileMain}>{children}</div>
      <div className={styles.overviewRail}>{value ? <ProgressRail completion={value} jump={(group,label) => open({group,label})}/> :
        error ? <p role="alert">{error}</p> : <LoadingRows label="Loading profile completion"/>}
        <MuiButton type="button" onClick={() => open()}>Open profile</MuiButton>
      </div>
    </div>
  );
}
export function AddressSearch({
  onSelect,
  context = "office",
  locationOnly=false,
  onCoordinates,
  renderLocationField,
  resolveAddress=true,
  editablePinLink,
  onApproximateLocation,
  locationVersion,
}: {
  context?: "office" | "project";
  locationOnly?:boolean;
  onCoordinates?:(latitude:number,longitude:number)=>void;
  renderLocationField?:(button:ReactNode)=>ReactNode;
  resolveAddress?:boolean;
  editablePinLink?: string;
  onApproximateLocation?: (point: PreciseLocation) => void;
  locationVersion?: number;
  onSelect: (data: {
    items: Option[];
    address: string;
    latitude?: number;
    longitude?: number;
    postalCode?: string;
  }) => void;
}) {
  const [q, setQ] = useState(""),
    [items, setItems] = useState<{ label: string; selection: string }[]>([]),
    [note, setNote] = useState("");
  const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[selecting,setSelecting]=useState(false),[active,setActive]=useState(-1);
  const root=useRef<HTMLFieldSetElement>(null),selectedLabel=useRef("");
  const locationRequest=useRef<AbortController|null>(null);
  useEffect(()=>()=>locationRequest.current?.abort(),[]);
  useEffect(() => {
    if (!locationRequest.current) return;
    locationRequest.current.abort();
    locationRequest.current = null;
    setLoading(false);
  }, [editablePinLink, locationVersion]);
  const listId=useId();
  useEffect(()=>{
    if(!open||locationOnly)return;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",outside);
    return()=>document.removeEventListener("pointerdown",outside);
  },[open,locationOnly]);
  useEffect(() => {
    const c = new AbortController();
    setItems([]);
    setActive(-1);
    if(q===selectedLabel.current){setLoading(false);return;}
    setNote("");
    if(q.trim().length<2){setLoading(false);return;}
    setLoading(true);
    const timer = setTimeout(() => {
      if (q.trim().length < 2) return;
      apiRequest<{ items: typeof items }>(
        "/profiles/places?q=" + encodeURIComponent(q),
        { signal: c.signal },
      )
        .then((r) => {
          if(c.signal.aborted)return;
          setItems(r.items);
          if (!r.items.length)
            setNote("No matching address. Try a nearby city or locality.");
        })
        .catch(() => {
          if (!c.signal.aborted)
            setNote("Address search is unavailable. Use the location fields below.");
        }).finally(()=>{if(!c.signal.aborted)setLoading(false);});
    }, 300);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q]);
  async function locate() {
    locationRequest.current?.abort();
    const controller=new AbortController();locationRequest.current=controller;
    setLoading(true);setOpen(true);setNote("");
    try {
        const pin=await preciseLocation({signal:controller.signal});
        if(controller.signal.aborted)return;
        onCoordinates?.(pin.latitude,pin.longitude);
        const success=`Device accuracy: ±${Math.ceil(pin.accuracy)} m. ${locationOnly?"Map link generated. Check the pin before saving.":"Location selected. Check the address details below."}`;
        if (editablePinLink !== undefined) {
          setNote("Check your pin on OpenMaps, then choose Use this location.");
          return;
        }
        if(!resolveAddress){setNote(success);return;}
        try {
          const r = await apiRequest<{ items: typeof items }>(
            "/profiles/places?latitude=" +
              pin.latitude +
              "&longitude=" +
              pin.longitude,
            {signal:controller.signal},
          );
          if(controller.signal.aborted)return;
          setItems(r.items);
          setActive(-1);
          if (r.items.length === 1 || locationOnly&&r.items.length>0) {if(await select(r.items[0],pin,controller.signal))setNote(success);}
          else setNote(`${success}${!r.items.length&&!locationOnly?" Choose your city below.":r.items.length?" Select your address.":""}`);
        } catch {
          if(!controller.signal.aborted)setNote(success+(!locationOnly?" Choose your city below.":""));
        }
    }catch(error){
      if(!controller.signal.aborted){
        if(error instanceof LocationAccuracyError && onApproximateLocation){
          onApproximateLocation(error.candidate);
          setNote("");
        }else setNote(error instanceof Error?error.message:"Location could not be obtained.");
      }
    }
    finally {
      if (locationRequest.current === controller && !controller.signal.aborted) {
        locationRequest.current = null;
        setLoading(false);
      }
    }
  }
  async function select(option:typeof items[number],pin?:{latitude:number;longitude:number},signal?:AbortSignal) {
    setSelecting(true);
    try {
      const result=await apiRequest<Parameters<typeof onSelect>[0]>("/profiles/places/select",{method:"POST",body:{selection:option.selection},signal});
      if(signal?.aborted)return false;
      onSelect(pin?{...result,latitude:pin.latitude,longitude:pin.longitude}:result);selectedLabel.current=option.label;setQ(option.label);setOpen(false);setItems([]);return true;
    }catch(e){if(!signal?.aborted)setNote(e instanceof Error?e.message:"Choose another address.");return false;}
    finally{if(!signal?.aborted)setSelecting(false);}
  }
  if(locationOnly)return <>
    {renderLocationField?.(<MuiButton type="button" className={styles.mapsLocateButton} disabled={loading||selecting} aria-label="Use my location" onClick={()=>void locate()}>
      {loading||selecting?<LoaderCircle size={15} className={styles.verificationSpinner} aria-hidden="true"/>:<LocateFixed size={15} aria-hidden="true"/>}<span>Use my location</span>
    </MuiButton>)}
    {note&&<small className={styles.mapLocationNote} role="status">{note}</small>}
    {loading&&<small className={styles.mapLocationNote} role="status">Finding your address…</small>}
  </>;
  return (
    <fieldset ref={root} className={styles.addressSearch} disabled={selecting} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false);}}>
      <legend>Find an address <FieldHelp label="Find an address">{locationOnly?"Use your device location to generate a Google Maps link. Check the country, state, city, complete address and postal code below before saving.":<>Search for your {context === "project" ? "project site" : "registered office"} by city, locality or street. Select a suggestion to fill the location fields below.</>}</FieldHelp></legend>
      <div className={locationOnly?styles.actions:styles.addressRow}>
        {!locationOnly&&<><Search size={17} aria-hidden="true"/>
        <MaterialInput
          type="search"
          aria-label="Find an address"
          role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={open?listId:undefined} aria-activedescendant={active>=0?`${listId}-${active}`:undefined}
          placeholder={context === "project" ? "Search project address, locality or city" : "Search office address, locality or city"}
          value={q}
          onChange={(e) => {setQ(e.target.value);setOpen(e.target.value.trim().length>=2);}}
          onFocus={()=>{if(items.length)setOpen(true);}}
          onKeyDown={e=>{
            if(e.key==="Escape"){e.preventDefault();setOpen(false);}
            if(e.key==="ArrowDown"||e.key==="ArrowUp"){
              e.preventDefault();setOpen(true);if(!items.length){setActive(-1);return;}const next=Math.max(0,Math.min(items.length-1,active+(e.key==="ArrowDown"?1:-1)));setActive(next);
              document.getElementById(`${listId}-${next}`)?.scrollIntoView({block:"nearest"});
            }
            if(e.key==="Enter"){e.preventDefault();if(open&&items[active])void select(items[active]);}
          }}
        /></>}
        <MuiButton type="button" disabled={loading} onClick={() => void locate()}>
          <LocateFixed size={16} aria-hidden="true"/> Use my location
        </MuiButton>
      </div>
      {!locationOnly&&open&&(loading||items.length>0||note)&&<div className={styles.addressDropdown}>
        {loading&&<p role="status">Finding addresses…</p>}
        <ul id={listId} role="listbox" aria-label="Address suggestions">{items.map((option,index)=><li key={option.selection} role="presentation">
          <button id={`${listId}-${index}`} type="button" role="option" aria-selected={index===active} onMouseDown={e=>e.preventDefault()} onClick={()=>void select(option)}>
            <MapPin size={17} aria-hidden="true"/><span>{option.label}</span>
          </button></li>)}</ul>
        {note&&<p role="status">{note}</p>}
      </div>}
      {(locationOnly||!open)&&note&&<small role="status">{note}</small>}
      {locationOnly&&loading&&<small role="status">Finding your address…</small>}
    </fieldset>
  );
}
export function RoleEditor({ initialSection, target, accountVersion, account }: { initialSection?: string; target?: ProfileTarget; accountVersion?: number; account: React.ReactNode }) {
  const editor = useRef<HTMLElement>(null);
  const [focusTarget,setFocusTarget] = useState<{id:string}>();
  const [p, setP] = useState<Profile>(),
    [index, setIndex] = useState(0),
    [changes, setChanges] = useState<Values>({}),
    [opts, setOpts] = useState<Option[]>([]);
  const [pendingFiles,setPendingFiles]=useState<Record<string,File>>({});
  const [locationDraft,setLocationDraft]=useState<WorkLocationPoint>();
  const [confirmedLocationLink,setConfirmedLocationLink]=useState("");
  const [locationVersion,setLocationVersion]=useState(0);
  const [submitting, setSubmitting] = useState(false);
  const profileRole = p?.role;
  const savedCompletion = p?.completion;
  useEffect(() => {
    if (profileRole && savedCompletion) window.dispatchEvent(new CustomEvent(profileCompletionEvent, {
      detail: {role: profileRole, completion: savedCompletion},
    }));
  }, [profileRole, savedCompletion]);
  const [publicationError,setPublicationError]=useState("");
  const [accountDirty,setAccountDirty]=useState(false);
  const [error, setError] = useState(""),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [reload, setReload] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    apiRequest<Profile>("/profiles/me", { signal: c.signal })
      .then((value) => {
        setP(value);
        setChanges({});
        setLocationDraft(undefined);
        setConfirmedLocationLink(String(value.values.googleMapsUrl ?? ""));
        setPendingFiles({});
        setError("");
        setErrors({});
        setIndex(
          Math.max(
            0,
            profileSteps(value.role).findIndex(
              (s) => s.title === (initialSection ?? target?.group) || s.section?.title === (initialSection ?? target?.group),
            ),
          ),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [reload, initialSection, target?.group]);
  const initialFieldId = p && target ? completionTarget(p.role,target.group,target.label)?.id : undefined;
  useEffect(() => {
    if (!profileRole) return;
    let request:AbortController|undefined;
    const refresh=(addressChanged: boolean)=>{
      request?.abort();request=new AbortController();const current=request;
      void apiRequest<Profile>("/profiles/me",{signal:current.signal}).then(fresh=>{
        if(current.signal.aborted)return;
        const workerAddress = addressChanged && profileRole === "BLUE_COLLAR_WORKER";
        setP(old=>old && old.role===fresh.role && old.revision<=fresh.revision ? {
          ...old, revision:fresh.revision, account:fresh.account, completion:fresh.completion,
          ...(workerAddress ? {values:fresh.values,listing:fresh.listing} : {}),
        } : old);
        if (workerAddress) setConfirmedLocationLink(String(fresh.values.googleMapsUrl??""));
      }).catch(e=>{if (!current.signal.aborted) setError(e.message);});
    };
    if (accountVersion) refresh(false);
    const updateAddress = () => refresh(true);
    window.addEventListener("tpp:shared-address-changed",updateAddress);
    return ()=>{request?.abort();window.removeEventListener("tpp:shared-address-changed",updateAddress);};
  },[accountVersion, profileRole]);
  useEffect(() => {
    if (initialFieldId) setFocusTarget({id:initialFieldId});
  }, [initialFieldId]);
  useEffect(() => {
    const container=editor.current;
    if(!focusTarget || !container || busy)return;
    let frame=0;
    const attempt=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        if(focusProfileField(focusTarget.id)){
          observer.disconnect();
          setFocusTarget(undefined);
        }
      });
    };
    const observer=new MutationObserver(attempt);
    observer.observe(container,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","disabled"]});
    attempt();
    return ()=>{observer.disconnect();cancelAnimationFrame(frame);};
  },[focusTarget,index,busy]);
  if (!p)
    return (
      <section className={styles.panel}>
        {error ? (
          <MuiButton type="submit" onClick={() => setReload((r) => r + 1)}>
            {error} - Retry
          </MuiButton>
        ) : (
          <LoadingRows label="Loading your profile" />
        )}
      </section>
    );
  const profile = p,
    sections = profileSteps(p.role),
    section = sections[index]?.section,
    values = { ...p.values, ...changes };
  const changedValues = Object.fromEntries(Object.entries(changes).filter(([key, value]) =>
    JSON.stringify(value ?? null) !== JSON.stringify(p.values[key] ?? null)));
  const hasUnsavedChanges = Object.keys(changedValues).length > 0 || Object.keys(pendingFiles).length > 0;
  const contactValues: Record<string, string | null> = {
    representative: p.account.fullName, contactName: p.account.fullName,
    contactEmail: p.account.email, contactPhone: p.account.phone, whatsapp: p.account.phone,
  };
  const missingContact = (section?.fields ?? []).filter(field => !values[field.key] && contactValues[field.key]);
  const completeSteps = new Set(sections.filter(step =>
    p.completion.completedSections.includes(step.title) &&
    !p.completion.incompleteSections.some(group => group.key === step.section?.title)
  ).map(step => step.title));
  function move(i: number) {
    if (i === index) return true;
    if (
      hasUnsavedChanges &&
      !window.confirm("Discard unsaved changes in this section?")
    )
      return;
    setChanges({});
    setPendingFiles({});
    setErrors({});
    setError("");
    setLocationDraft(undefined);
    setConfirmedLocationLink(String(profile.values.googleMapsUrl??""));
    setIndex(i);
    return true;
  }
  function jump(group: string, label: string) {
    const destination=completionTarget(profile.role,group,label);
    if(!destination || !move(destination.step))return;
    setFocusTarget({id:destination.id});
  }
  function change(key: string, value: unknown) {
    if(key==="googleMapsUrl")setLocationDraft(undefined);
    const oldRows=values[key];
    if(Array.isArray(oldRows)&&Array.isArray(value)&&value.length<oldRows.length){
      setPendingFiles(current=>Object.fromEntries(Object.entries(current).flatMap(([path,file])=>{
        if(!path.startsWith(key+"."))return [[path,file]];
        const [field,index]=path.split(":");
        const nextIndex=value.indexOf(oldRows[Number(index)]);
        return nextIndex<0?[]:[[field+":"+nextIndex,file]];
      })));
    }
    setChanges((old) => {
      const result = { ...old, [key]: value };
      const clear = (parent: string) =>
        (section?.fields ?? [])
          .filter((f) => f.parent === parent)
          .forEach((f) => {
            result[f.key] = f.kind === "masters" ? [] : null;
            clear(f.key);
          });
      const previous = old[key] ?? profile.values[key];
      if (
        !Array.isArray(previous) ||
        !Array.isArray(value) ||
        previous.some((id) => !value.includes(id))
      )
        clear(key);
      return result;
    });
    setErrors((e) => ({ ...e, [key]: "" }));
  }
  function fail(e: unknown) {
    const fields = e instanceof ApiClientError ? e.fieldErrors : {};
    const normalized=splitFieldErrors(Object.fromEntries(Object.entries(fields).map(([key,value])=>[key.replace(/^values\./,""),value])),
      [...roleSections[profile.role].flatMap(section=>section.fields.map(field=>field.key)),"fullName","phone","email","logoUrl","aboutMe","location"]);
    setError([Object.keys(normalized.fields).length?"Check the highlighted fields and save again.":"",normalized.general].filter(Boolean).join(" ") || (e instanceof Error?e.message:"Could not save."));
    setErrors(normalized.fields);
    const first=Object.keys(normalized.fields)[0];
    if(first){
      const step=sections.findIndex(item=>item.section?.fields.some(field=>field.key===first));
      if(step>=0)setIndex(step);
      else if(["fullName","phone","email","logoUrl","aboutMe","location"].includes(first))setIndex(0);
      setFocusTarget({id:profileFieldId(first)});
    }
  }
  function editWorkLocation(point:WorkLocationPoint){
    setLocationVersion(version=>version+1);
    setLocationDraft(point);
  }
  function beginLocationSelection(latitude:number,longitude:number){
    change("googleMapsUrl",googleMapsPinUrl({latitude,longitude}));
    setLocationDraft({latitude,longitude});
  }
  function confirmWorkLocation(link:string){
    setLocationVersion(version=>version+1);
    setLocationDraft(undefined);
    change("googleMapsUrl",link);
    setConfirmedLocationLink(link);
  }
  function cancelWorkLocation(){
    setLocationVersion(version=>version+1);
    setLocationDraft(undefined);
    if(String(values.googleMapsUrl??"")!==confirmedLocationLink)change("googleMapsUrl",confirmedLocationLink||null);
  }
  async function persist() {
    if(!section)return;
    if(profile.role!=="BLUE_COLLAR_WORKER"&&section.fields.some(field=>field.key==="googleMapsUrl") && (locationDraft || String(values.googleMapsUrl??"")!==confirmedLocationLink)){
      throw new ApiClientError("Confirm your map location before saving.",422,{googleMapsUrl:"Choose Use this location on OpenMaps to confirm your location."});
    }
    let fresh = profile;
    const savedChanges={...changedValues};
    const invalidLinks: Record<string, string> = {};
    for (const field of section.fields.filter(field => field.kind === "url")) {
      if (!(field.key in savedChanges)) continue;
      const value = savedChanges[field.key];
      if (value == null || value === "") continue;
      const link = normalizeProfileUrl(String(value));
      if (!link) {savedChanges[field.key] = null; continue;}
      try {
        const parsed = new URL(link);
        if (!["http:", "https:"].includes(parsed.protocol) || link.length > 2048) throw new Error();
        savedChanges[field.key] = link;
      } catch {
        invalidLinks[field.key] = `Enter a valid ${field.label.toLowerCase()}, for example https://example.com.`;
      }
    }
    if (Object.keys(invalidLinks).length) throw new ApiClientError("Check the highlighted fields and save again.", 422, invalidLinks);
    for(const [path,file] of Object.entries(pendingFiles)){
      const [filePath,rowIndex]=path.split(":");
      fresh=await upload(filePath,file,fresh.revision);
      setPendingFiles(current=>{const next={...current};delete next[path];return next;});
      if(filePath.includes(".")){
        const [parent,child]=filePath.split(".");
        const rows=(savedChanges[parent]??fresh.values[parent]) as Values[]|undefined;
        if(rows)savedChanges[parent]=rows.map((row,index)=>index===Number(rowIndex)?{...row,[child]:fresh.files.find(a=>a.field===filePath)?.id}:row);
      }
    }
    if(Object.keys(savedChanges).length)fresh=await apiRequest<Profile>("/profiles/me/"+profile.role,{
      method:"PATCH",body:{revision:fresh.revision,section:section.title,values:savedChanges,...(profile.role==="BLUE_COLLAR_WORKER"&&profile.values.currency&&savedChanges.currency?{applyCurrencyToRates:true}:{})},
    });
    setP(fresh);setChanges({});setError("");setErrors({});
    setConfirmedLocationLink(String(fresh.values.googleMapsUrl??""));
  }
  async function save(advance: boolean) {
    if (busy || (!advance && !hasUnsavedChanges)) return;
    if(advance&&["VENDOR","PROFESSIONAL"].includes(profile.role)&&section){
      const missing=section.fields.filter(field=>profileFieldRequired(field,values,[...profile.selected,...opts])&&
        !(field.kind==="file"?pendingFiles[field.key]||values[field.key]:Array.isArray(values[field.key])?(values[field.key] as unknown[]).length:values[field.key]===false||String(values[field.key]??"").trim()));
      if(missing.length){fail(new ApiClientError("Check the highlighted fields and save again.",422,Object.fromEntries(missing.map(field=>[field.key,`Enter ${field.label.toLowerCase()}.`]))));return;}
    }
    if((section?.title==="Registration"||(profile.role==="PROFESSIONAL"&&section?.title==="Experience"))&&values.reraRegistered===true&&!String(values.reraNumber??"").trim()){
      fail(new ApiClientError("Check the highlighted fields and save again.",422,{reraNumber:"Enter your RERA registration number."}));return;
    }
    setBusy(true);
    try {
      await persist();
      toast.success("Profile section saved.");
      if(advance)setIndex(i=>Math.min(i+1,sections.length-1));
    } catch(e){fail(e);} finally{setBusy(false);}
  }
  async function upload(path:string,file:File,revision=profile.revision) {
    const params=new URLSearchParams({name:file.name,field:path,revision:String(revision)});
    await apiRequest("/profiles/files?"+params,{method:"POST",body:new Blob([file],{type:"application/octet-stream"})});
    const fresh=await apiRequest<Profile>("/profiles/me");
    setP(fresh);
    return fresh;
  }
  async function removeFile(asset: ProfileAsset, clearField: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const query = new URLSearchParams({revision: String(profile.revision), scope: clearField ? "field" : "file"});
      const fresh = await apiRequest<Profile>("/profiles/files/" + encodeURIComponent(asset.id) + "?" + query, {method:"DELETE"});
      const [parent, child] = asset.field.split(".");
      if (child) setChanges(old => {
        const rows = old[parent];
        return Array.isArray(rows) ? {...old, [parent]: rows.map(row => row?.[child] === asset.id ? {...row,[child]:null} : row)} : old;
      });
      setP(fresh);
      window.dispatchEvent(new CustomEvent(profileCompletionEvent,{detail:{role:fresh.role,completion:fresh.completion}}));
      setError("");
      toast.success("Saved file removed.");
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  const renderField=(f: typeof roleSections[Profile["role"]][number]["fields"][number],endAdornment?:ReactNode)=><ProfileInput
    key={f.key} field={{...f,required:profileFieldRequired(f,values,[...p.selected,...opts])}} values={values} profile={{...p,selected:[...p.selected,...opts]}} error={p.role==="BLUE_COLLAR_WORKER"&&["workerAddress","googleMapsUrl"].includes(f.key)?[errors.workerAddress,errors.googleMapsUrl].filter(Boolean).join(" "):workerErrors[f.key]??errors[f.key]}
    onOption={option=>setOpts(old=>[...old.filter(item=>item.id!==option.id),option])}
    endAdornment={endAdornment}
    change={change} upload={upload} pendingFiles={pendingFiles} removeFile={removeFile} removingDisabled={busy}
    stageFile={(path,file)=>setPendingFiles(current=>({...current,[path]:file}))}/>;
  const roleAccount = index===0&&Boolean(section);
  const worker=p.role==="BLUE_COLLAR_WORKER";
  const workerErrors:Record<string,string>={...errors};
  if(worker)for(const field of sections.flatMap(step=>step.section?.fields??[])){
    const value=values[field.key];
    if(profileFieldRequired(field,values,[...p.selected,...opts])&&(value==null||typeof value==="string"&&!value.trim()||Array.isArray(value)&&!value.length))workerErrors[field.key]||=`Complete ${field.label.toLowerCase()}.`;
  }
  const editingWorkerLocation=worker&&Boolean(locationDraft||String(values.googleMapsUrl??"")!==confirmedLocationLink);
  const whatsappPreference=section?.fields.some(field=>field.key==="useMobileForWhatsapp");
  const ready =
    p.completion.percentage === 100 &&
    p.verification!=="SUSPENDED";
  return (
    <section ref={editor} className={styles.panel} data-profile-role={p.role} data-worker-ready={worker&&ready||undefined} aria-label="Role profile">
      <div className={styles.profileLayout}><div className={styles.profileMain}>
      <header className={styles.editorHeader}><div className={styles.editorIcon}>{p.role==="BUILDER"?<Building2 size={23}/>:<UserRound size={23}/>}</div><div><h2>
        {p.role === "BLUE_COLLAR_WORKER"
          ? "Skilled worker"
          : p.role === "WHITE_COLLAR_SEEKER"
            ? "Job seeker"
            : p.role[0] + p.role.slice(1).toLowerCase()}{" "}
        profile
      </h2>
      <p>
        {p.account.fullName}
        &middot; {worker?(p.listing?.listed?"listed":"not listed"):(p.history[0]?.reason?.startsWith("Automated profile check completed")?"profile checked":p.verification==="SUSPENDED"?"restricted":"profile saved")}
      </p>{worker&&<span className={styles.workerAvailability} data-busy={values.availability==="Busy"||values.availabilityPreference==="Busy"||undefined} role="status">{values.availability==="Busy"||values.availabilityPreference==="Busy"?"Busy":String(values.availabilityPreference||"Available")}</span>}</div></header>
      {p.history[0]?.reason && !p.history[0].reason.startsWith("Automated profile check completed") && (
        <small>Latest update &middot; {p.history[0].reason}</small>
      )}
      {sections.length>1&&<nav className={styles.steps} aria-label="Profile steps">
        {sections.map((s, i) => (
          <MuiButton
            type="button"
            disabled={busy}
            aria-current={i === index ? "step" : undefined}
            key={s.title}
            aria-label={`Step ${i + 1}: ${s.title}${completeSteps.has(s.title) ? ", complete" : ""}`}
            onClick={() => move(i)}
          >
            <span aria-hidden="true">{i === index || !completeSteps.has(s.title) ? i + 1 : "✓"}</span>
            {s.title}
          </MuiButton>
        ))}
      </nav>}
      <div id="profile-account" hidden={index !== 0}>
        <AccountStepContext.Provider value={roleAccount ? {
          role:p.role,completion:p.completion.percentage,
          missingRequired:p.completion.incompleteSections.flatMap(group=>group.missing),
          hideLocation:["VENDOR","PROFESSIONAL","BLUE_COLLAR_WORKER"].includes(p.role),
          canContinue:sections.length>1,
          contactFields:worker?section!.fields.filter(field=>field.key==="whatsapp").map(field=>renderField(field)):undefined,
          afterAbout:<>
            {worker&&<section aria-label="Work and rate"><h3>Work and rate</h3><div className={styles.fields}>
              {section!.fields.filter(field=>["trade","rate"].includes(field.key)).map(field=>field.key==="rate"?<WorkerRate key="rate" values={values} errors={workerErrors} change={change}/>:renderField(field))}
            </div></section>}
            {!worker&&section!.fields.some(field=>field.key==="googleMapsUrl")&&<AddressSearch locationOnly resolveAddress={!worker}
              editablePinLink={worker ? String(values.googleMapsUrl ?? "") : undefined}
              locationVersion={locationVersion}
              onApproximateLocation={setLocationDraft}
              renderLocationField={button=>section!.fields.filter(field=>field.key===(worker&&!editingWorkerLocation?"workerAddress":"googleMapsUrl")).map(field=>renderField(field,button))}
              onCoordinates={beginLocationSelection}
              onSelect={()=>undefined}/>}
            {!worker&&section!.fields.some(field=>field.key==="googleMapsUrl")&&<WorkerMap label="Profile location" link={values.googleMapsUrl} draft={locationDraft}
              confirmed={String(values.googleMapsUrl??"")===confirmedLocationLink}
              onEdit={editWorkLocation}
              onDismissDraft={cancelWorkLocation}
              onChange={confirmWorkLocation}/>}
            <div className={styles.fields}>{section!.fields.filter(field=>field.key!=="cover"&&!((p.role==="PROFESSIONAL"||worker)&&field.key==="googleMapsUrl")&&!(worker&&["workerAddress","whatsapp","trade","rate","currency","rateType"].includes(field.key))&&(!whatsappPreference||!["useMobileForWhatsapp","whatsapp"].includes(field.key))).map(field=>renderField(field))}</div>
          </>,
          media:section!.fields.some(field=>field.key==="cover")?section!.fields.filter(field=>field.key==="cover").map(field=>renderField(field)):null,
          whatsapp:whatsappPreference?{number:String(values.whatsapp??""),sameAsMobile:typeof values.useMobileForWhatsapp==="boolean"?values.useMobileForWhatsapp:null,error:errors.whatsapp,
            change:number=>change("whatsapp",number),choose:(same,phone)=>{
              setChanges(old=>({...old,useMobileForWhatsapp:same,whatsapp:same?phone:values.whatsapp===phone?null:values.whatsapp??null}));
              setErrors(old=>({...old,whatsapp:""}));
            }}:undefined,
          dirty:hasUnsavedChanges,
          accountDirtyChanged:worker?setAccountDirty:undefined,
          busy:worker?busy:undefined,
          save:async()=>{try{await persist();}catch(e){fail(e);throw e;}},continued:()=>setIndex(i=>Math.min(i+1,sections.length-1)),setBusy,
        }:null}>{account}</AccountStepContext.Provider>
      </div>
      {section && !roleAccount && <form noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(
            (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
              "continue",
          );
        }}
      >
        <fieldset disabled={busy}>
          <legend>{section.title}</legend>
          {p.role !== "VENDOR" && !worker && missingContact.length > 0 && <MuiButton type="button" onClick={() => {
            const contact = Object.fromEntries(missingContact.map(({key}) => [key, contactValues[key]]));
            setChanges(old => ({...old, ...contact}));
          }}>{missingContact.length === 1 && missingContact[0].key === "whatsapp"
            ? "Use my mobile number for WhatsApp" : "Use my account contact details"}</MuiButton>}
          {p.role!=="PROFESSIONAL"&&!worker&&section.fields.some((f) => f.key === "country") && (
            <AddressSearch
              locationOnly={p.role==="VENDOR"}
              renderLocationField={p.role==="VENDOR"?button=>section.fields.filter(field=>field.key==="googleMapsUrl").map(field=>renderField(field,button)):undefined}
              locationVersion={locationVersion}
              onApproximateLocation={section.fields.some(field=>field.key==="googleMapsUrl")?setLocationDraft:undefined}
              onCoordinates={section.fields.some(field=>field.key==="googleMapsUrl")?beginLocationSelection:undefined}
              onSelect={(r) => {
                setOpts(r.items);
                const patch: Values = {};
                for (const f of section.fields) {
                  if (
                    ["country", "state", "city", "locality"].includes(f.key) &&
                    f.kind === "master"
                  )
                    patch[f.key] =
                      r.items.find((o) => o.kind === f.master)?.id ?? null;
                  else if (f.key === "localityText") patch[f.key] = r.items.find(o=>o.kind==="LOCALITY")?.name ?? null;
                  else if (["address", "latitude", "longitude", "postalCode"].includes(f.key) && r[f.key as "address"|"latitude"|"longitude"|"postalCode"]!=null)
                    patch[f.key] =
                      r[f.key as "address" | "latitude" | "longitude" | "postalCode"] ?? null;
                  else if (f.key === "citiesServed" && f.parent === "state")
                    patch[f.key] = r.items
                      .filter((o) => o.kind === "CITY")
                      .map((o) => o.id);
                  else if (f.parent) patch[f.key] = [];
                }
                setChanges((old) => ({ ...old, ...patch }));
              }}
            />
          )}
          {p.role!=="VENDOR"&&section.fields.some(f=>f.key==="country")&&section.fields.filter(f=>f.key==="googleMapsUrl").map(f=>renderField(f))}
          <div className={styles.fields}>
            {worker&&section.title==="Work and rate"?<>{section.fields.filter(field=>!["currency","rateType"].includes(field.key)).map(field=>field.key==="rate"?<WorkerRate key="rate" values={values} errors={errors} change={change}/>:renderField(field))}</>:p.role==="BUILDER"&&section.title==="Markets"?<BuilderMarkets fields={section.fields} values={values} profile={{...p,selected:[...p.selected,...opts]}} renderField={f=>renderField(f)} apply={(defaults,options)=>{setOpts(old=>[...new Map([...old,...options].map(o=>[o.id,o])).values()]);setChanges(old=>({...old,...defaults}));}}/>:
              section.fields.filter(f=>profileFieldVisible(f,values,[...p.selected,...opts])&&!(f.key==="googleMapsUrl"&&section.fields.some(item=>item.key==="country"))).map(f=>renderField(f))}
          </div>
          {section.fields.some(field=>field.key==="googleMapsUrl")&&<WorkerMap label="Profile location" link={values.googleMapsUrl} draft={locationDraft}
            confirmed={String(values.googleMapsUrl??"")===confirmedLocationLink}
            onEdit={editWorkLocation} onDismissDraft={cancelWorkLocation} onChange={confirmWorkLocation}/>}
        </fieldset>
        {error && (
          <p role="alert">
            {error}{" "}
            {error !== "Check the highlighted fields and save again." && <MuiButton
              type="button"
              onClick={() => {
                if (
                  !Object.keys(changes).length ||
                  window.confirm("Reload and discard unsaved changes?")
                )
                  setReload((n) => n + 1);
              }}
            >
              Reload saved profile
            </MuiButton>}
          </p>
        )}
        <div className={styles.actions}>
          <MuiButton variant="contained" className={styles.primary} disabled={busy || !hasUnsavedChanges} type="submit">
            Save
          </MuiButton>
          {index < sections.length - 1 && (
            <MuiButton variant="contained" type="submit" value="continue" disabled={busy}>
              Save &amp; Continue
            </MuiButton>
          )}
        </div>
      </form>}
      {p.role==="PROFESSIONAL"&&section?.title==="Practice"&&<ProfessionalServicesManager profileId={p.id} country={p.selected.find(option=>option.id===p.values.country)?.code}/>}
      {ready && !["BUYER","OWNER"].includes(p.role) && (
        <div className={`${styles.verificationActions} ${worker?styles.workerListingActions:""}`} aria-label={worker?"Profile listing actions":undefined}>
        <MuiButton type="button" variant="contained" className={styles.verificationSubmit}
          startIcon={submitting ? <LoaderCircle size={17} className={styles.verificationSpinner} aria-hidden="true"/> :worker?<Globe size={17} aria-hidden="true"/>: <ShieldCheck size={17} aria-hidden="true"/>}
          disabled={busy || hasUnsavedChanges || Boolean(worker&&(p.listing?.listed||accountDirty))} aria-busy={submitting}
          onClick={async () => {
            if (busy || hasUnsavedChanges || worker&&(accountDirty||p.listing?.listed)) return;
            setSubmitting(true);
            setBusy(true);
            setPublicationError("");
            try {
              setP(
                await apiRequest<Profile>(worker?"/profiles/me/list":"/profiles/me/submit", {
                  method: "POST",
                  body: { revision: p.revision },
                }),
              );
              toast.success(worker?"Your profile is now listed.":"Profile checked successfully.");
            } catch (e) {
              const labels:Record<string,string>={logoUrl:"profile photo",aboutMe:"About me",fullName:"full name",workerAddress:"worker address",trade:"work purpose"};
              setPublicationError(e instanceof ApiClientError&&e.listingIssues.length
                ?"Please update the flagged profile content: "+[...new Set(e.listingIssues.map(issue=>labels[issue.field]??issue.field))].join(", ")+"."
                :e instanceof Error?e.message:"Could not list your profile. Please try again.");
              fail(e);
            } finally {
              setSubmitting(false);
              setBusy(false);
            }
          }}
        >
          {worker?(submitting?"Checking profile…":p.listing?.listed?"Profile listed":"List my profile"):(submitting?"Submitting…":"Check my profile")}
        </MuiButton>
        {worker&&(hasUnsavedChanges||accountDirty)&&<small>Save your changes before listing your profile.</small>}
        {publicationError&&<p role="alert">{publicationError}</p>}
        </div>
      )}
      </div>
      <ProgressRail completion={p.completion} jump={jump} busy={busy}/></div>
    </section>
  );
}
