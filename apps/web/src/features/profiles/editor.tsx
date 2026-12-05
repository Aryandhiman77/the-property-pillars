"use client";

import {MaterialInput} from "@/components/ui/material-fields";
import {AccountStepContext} from "./account-step";
import MuiButton from "@mui/material/Button";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {Building2, LoaderCircle, LocateFixed, MapPin, Search, ShieldCheck, UserRound} from "lucide-react";
import {BuilderMarkets} from "./builder-markets";
import {FieldHelp} from "@/components/ui/field-help";
import toast from "react-hot-toast";
import { normalizeProfileUrl, profileFieldRequired, profileFieldVisible, roleSections } from "@the-property-pillar/contracts";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { LoadingRows } from "@/components/ui/loading-skeleton";
import {
  ProfileInput,
  type Completion,
  type Profile,
  type Values,
  type Option,
} from "./controls";
import styles from "./profiles.module.css";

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
}: {
  context?: "office" | "project";
  locationOnly?:boolean;
  onCoordinates?:(latitude:number,longitude:number)=>void;
  renderLocationField?:(button:ReactNode)=>ReactNode;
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
    setNote("");
    setActive(-1);
    if(q.trim().length<2||q===selectedLabel.current){setLoading(false);return;}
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
    if (!navigator.geolocation) {
      setNote("Use the city search or dropdowns below.");
      return;
    }
    setLoading(true);setOpen(true);setNote("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        onCoordinates?.(pos.coords.latitude,pos.coords.longitude);
        try {
          const r = await apiRequest<{ items: typeof items }>(
            "/profiles/places?latitude=" +
              pos.coords.latitude +
              "&longitude=" +
              pos.coords.longitude,
          );
          setItems(r.items);
          setActive(-1);
          if (r.items.length === 1 || locationOnly&&r.items.length>0) {if(await select(r.items[0]))setNote("Location selected. Check the address details below.");}
          else setNote(r.items.length ? "Select your address." : locationOnly?"Map link generated. Choose your city and enter the complete address below.":"No nearby city was found. Search for your city below.");
        } catch {
          setNote(locationOnly?"Map link generated. Enter your address and postal code below.":"Choose a city below.");
        } finally{setLoading(false);}
      },
      () => {setNote("Enter your city below.");setLoading(false);},
      { timeout: 8000 },
    );
  }
  async function select(option:typeof items[number]) {
    setSelecting(true);
    try {
      const result=await apiRequest<Parameters<typeof onSelect>[0]>("/profiles/places/select",{method:"POST",body:{selection:option.selection}});
      onSelect(result);selectedLabel.current=option.label;setQ(option.label);setOpen(false);setItems([]);return true;
    }catch(e){setNote(e instanceof Error?e.message:"Choose another address.");return false;}
    finally{setSelecting(false);}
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
function fieldId(profile: Profile, group: string, label: string) {
  if (group === "Account") {
    const keys: Record<string,string> = {"Full name":"name","Mobile number":"phone",Email:"email"};
    return "account-field-" + keys[label];
  }
  const section = roleSections[profile.role].find(item => item.title === group);
  return "profile-field-" + section?.fields.find(field => field.label === label)?.key;
}

function focusField(id: string) {
  const field = document.getElementById(id);
  if (!field) return false;
  field.scrollIntoView({block: "center"});
  const control = field.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])');
  (control ?? field).focus({preventScroll: true});
  return true;
}

function profileSteps(role: Profile["role"]) {
  const sections = roleSections[role];
  const personal = sections.find(section => ["Personal","Contact person","Account"].includes(section.title));
  return [{title:"Account",section:personal}, ...sections.filter(section => section !== personal).map(section => ({title:section.title,section}))];
}

export function RoleEditor({ initialSection, target, accountVersion, account }: { initialSection?: string; target?: ProfileTarget; accountVersion?: number; account: React.ReactNode }) {
  const [p, setP] = useState<Profile>(),
    [index, setIndex] = useState(0),
    [changes, setChanges] = useState<Values>({}),
    [opts, setOpts] = useState<Option[]>([]);
  const [pendingFiles,setPendingFiles]=useState<Record<string,File>>({});
  const [submitting, setSubmitting] = useState(false);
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
        setPendingFiles({});
        setError("");
        setErrors({});
        setIndex(
          Math.max(
            0,
            profileSteps(value.role).findIndex(
              (s) => s.title === initialSection || s.section?.title === initialSection,
            ),
          ),
        );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [reload, initialSection]);
  const initialFieldId = p && target ? fieldId(p,target.group,target.label) : undefined;
  useEffect(() => {
    if (!accountVersion) return;
    const controller = new AbortController();
    apiRequest<Profile>("/profiles/me", {signal:controller.signal})
      .then(({account,completion,revision}) => setP(old => old ? {...old,account,completion,revision} : old))
      .catch(e => {if (!controller.signal.aborted) setError(e.message);});
    return () => controller.abort();
  }, [accountVersion]);
  useEffect(() => {
    if (!initialFieldId || focusField(initialFieldId)) return;
    const container = document.getElementById("profile-account");
    if (!container || !initialFieldId.startsWith("account-field-")) return;
    const observer = new MutationObserver(() => {if (focusField(initialFieldId)) observer.disconnect();});
    observer.observe(container,{childList:true,subtree:true});
    return () => observer.disconnect();
  }, [initialFieldId]);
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
    setIndex(i);
    return true;
  }
  function jump(group: string, label: string) {
    const step = sections.findIndex((item) => item.title === group || item.section?.title === group);
    if (step >= 0 && !move(step)) return;
    requestAnimationFrame(() => focusField(fieldId(profile,group,label)));
  }
  function change(key: string, value: unknown) {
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
    setError(Object.keys(fields).length ? "Check the highlighted fields and save again." : e instanceof Error ? e.message : "Could not save.");
    setErrors(fields);
    const first = Object.keys(fields)[0];
    if (first) requestAnimationFrame(() => focusField("profile-field-" + first));
  }
  async function persist() {
    if(!section)return;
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
      method:"PATCH",body:{revision:fresh.revision,section:section.title,values:savedChanges},
    });
    setP(fresh);setChanges({});setError("");setErrors({});
  }
  async function save(advance: boolean) {
    if (busy || (!advance && !hasUnsavedChanges)) return;
    if(advance&&profile.role==="VENDOR"&&section){
      const missing=section.fields.filter(field=>profileFieldRequired(field,values,[...profile.selected,...opts])&&
        !(field.kind==="file"?pendingFiles[field.key]||values[field.key]:Array.isArray(values[field.key])?(values[field.key] as unknown[]).length:values[field.key]===false||String(values[field.key]??"").trim()));
      if(missing.length){setErrors(Object.fromEntries(missing.map(field=>[field.key,`Enter ${field.label.toLowerCase()}.`])));requestAnimationFrame(()=>focusField("profile-field-"+missing[0].key));return;}
    }
    if(section?.title==="Registration"&&values.reraRegistered===true&&!String(values.reraNumber??"").trim()){
      setErrors({reraNumber:"Enter your RERA registration number."});
      requestAnimationFrame(()=>focusField("profile-field-reraNumber"));return;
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
  const renderField=(f: typeof roleSections[Profile["role"]][number]["fields"][number],endAdornment?:ReactNode)=><ProfileInput
    key={f.key} field={{...f,required:profileFieldRequired(f,values,[...p.selected,...opts])}} values={values} profile={{...p,selected:[...p.selected,...opts]}} error={errors[f.key]}
    onOption={option=>setOpts(old=>[...old.filter(item=>item.id!==option.id),option])}
    endAdornment={endAdornment}
    change={change} upload={upload} pendingFiles={pendingFiles}
    stageFile={(path,file)=>setPendingFiles(current=>({...current,[path]:file}))}/>;
  const roleAccount = index===0&&Boolean(section);
  const whatsappPreference=section?.fields.some(field=>field.key==="useMobileForWhatsapp");
  const ready =
    p.completion.percentage === 100 &&
    ["NOT_SUBMITTED", "REJECTED", "CHANGES_REQUIRED"].includes(p.verification);
  return (
    <section className={styles.panel} aria-label="Role profile">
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
        &middot; {p.verification.replaceAll("_", " ").toLowerCase()}
      </p></div></header>
      {p.history[0]?.reason && (
        <small>Latest update &middot; {p.history[0].reason}</small>
      )}
      <nav className={styles.steps} aria-label="Profile steps">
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
      </nav>
      <div id="profile-account" hidden={index !== 0}>
        <AccountStepContext.Provider value={roleAccount ? {
          hideLocation:p.role==="VENDOR",
          afterAbout:<div className={styles.fields}>{section!.fields.filter(field=>field.key!=="cover"&&(!whatsappPreference||!["useMobileForWhatsapp","whatsapp"].includes(field.key))).map(field=>renderField(field))}</div>,
          media:section!.fields.filter(field=>field.key==="cover").map(field=>renderField(field)),
          whatsapp:whatsappPreference?{number:String(values.whatsapp??""),sameAsMobile:typeof values.useMobileForWhatsapp==="boolean"?values.useMobileForWhatsapp:null,error:errors.whatsapp,
            change:number=>change("whatsapp",number),choose:(same,phone)=>{
              setChanges(old=>({...old,useMobileForWhatsapp:same,whatsapp:same?phone:values.whatsapp===phone?null:values.whatsapp??null}));
              setErrors(old=>({...old,whatsapp:""}));
            }}:undefined,
          dirty:hasUnsavedChanges,
          save:async()=>{try{await persist();}catch(e){fail(e);throw e;}},continued:()=>setIndex(1),setBusy,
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
          {p.role !== "VENDOR" && missingContact.length > 0 && <MuiButton type="button" onClick={() => {
            const contact = Object.fromEntries(missingContact.map(({key}) => [key, contactValues[key]]));
            setChanges(old => ({...old, ...contact}));
          }}>{missingContact.length === 1 && missingContact[0].key === "whatsapp"
            ? "Use my mobile number for WhatsApp" : "Use my account contact details"}</MuiButton>}
          {section.fields.some((f) => f.key === "country") && (
            <AddressSearch
              locationOnly={p.role==="VENDOR"}
              renderLocationField={p.role==="VENDOR"?button=>section.fields.filter(field=>field.key==="googleMapsUrl").map(field=>renderField(field,button)):undefined}
              onCoordinates={p.role==="VENDOR"?(latitude,longitude)=>change("googleMapsUrl",`https://www.google.com/maps?q=${latitude},${longitude}`):undefined}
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
            {p.role==="BUILDER"&&section.title==="Markets"?<BuilderMarkets fields={section.fields} values={values} profile={{...p,selected:[...p.selected,...opts]}} renderField={f=>renderField(f)} apply={(defaults,options)=>{setOpts(old=>[...new Map([...old,...options].map(o=>[o.id,o])).values()]);setChanges(old=>({...old,...defaults}));}}/>:
              section.fields.filter(f=>profileFieldVisible(f,values,[...p.selected,...opts])&&!(f.key==="googleMapsUrl"&&section.fields.some(item=>item.key==="country"))).map(f=>renderField(f))}
          </div>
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
      {ready && (
        <div className={styles.verificationActions}>
        <MuiButton type="button" variant="contained" className={styles.verificationSubmit}
          startIcon={submitting ? <LoaderCircle size={17} className={styles.verificationSpinner} aria-hidden="true"/> : <ShieldCheck size={17} aria-hidden="true"/>}
          disabled={busy || hasUnsavedChanges} aria-busy={submitting}
          onClick={async () => {
            if (busy || hasUnsavedChanges) return;
            setSubmitting(true);
            setBusy(true);
            try {
              setP(
                await apiRequest<Profile>("/profiles/me/submit", {
                  method: "POST",
                  body: { revision: p.revision },
                }),
              );
              toast.success("Profile submitted for verification.");
            } catch (e) {
              fail(e);
            } finally {
              setSubmitting(false);
              setBusy(false);
            }
          }}
        >
          {submitting ? "Submitting…" : "Submit for verification"}
        </MuiButton>
        </div>
      )}
      </div>
      <ProgressRail completion={p.completion} jump={jump} busy={busy}/></div>
    </section>
  );
}
