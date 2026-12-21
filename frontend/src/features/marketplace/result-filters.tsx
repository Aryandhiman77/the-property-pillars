"use client";

import {MaterialInput, MaterialSelect} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";
import {BadgeCheck, ChevronDown, ShieldCheck, Star} from "lucide-react";

import {useEffect, useRef, useState, type FormEvent, type ReactNode} from "react";
import {AREA_UNITS, propertyTypeKey} from "@the-property-pillar/contracts";
import {useLocationCurrency} from "@/components/ui/location-currency";
import {propertyAmenityFields} from "@/config/property-amenities";
import {PropertyOptionPicker} from "./property-extras";
import {apiRequest} from "@/lib/api/client";
import {directoryFilterOptions, displayOption} from "@/features/home/search-scopes";
import type {DirectoryKey} from "@/config/marketplace";
import {PropertyFilterPanel, BudgetRange, SearchFacet} from "./property-filter-panel";
import css from "./listing-results.module.css";
import styles from "./directory.module.css";
import {WorkerFilters} from "@/features/skilled-services/worker-filters";

export type ResultFilters = {kind: DirectoryKey; value: string; facetQuery?:string; onChange: (value: string) => void; locationFilter?: (facets:Record<string,string[]>) => ReactNode; clearAll?:()=>void; defaultCurrency?:string;intent?:string;onIntentChange?:(value:string)=>void};
type Scope = Parameters<typeof directoryFilterOptions>[0];


export function AdvancedResultFilters(props: ResultFilters) {
  if(props.kind==="workers")return <WorkerFilters {...props}/>;
  return <ResultFilterForm key={props.kind} {...props} />;
}

function FilterGroup({title, children, initialOpen = false}: {title:string;children:ReactNode;initialOpen?:boolean}) {
  const [opened, setOpened] = useState(initialOpen);
  return <details className={styles.filterGroup} open={initialOpen} onToggle={event => {
    if (event.currentTarget.open) setOpened(true);
  }}><summary className={css.filterHeading}><span>{title}</span><ChevronDown className={css.filterChevron} size={15} aria-hidden="true"/></summary>{opened && <div>{children}</div>}</details>;
}

function ResultFilterForm({kind, value, facetQuery = "", onChange, locationFilter, clearAll, intent="", onIntentChange,defaultCurrency:providedCurrency}: ResultFilters) {
  const [fields, setFields] = useState(() => new URLSearchParams(value));
  const {currency:locationCurrency}=useLocationCurrency(fields.get("country")||undefined);
  const defaultCurrency=fields.get("currency")||providedCurrency||locationCurrency;
  const [facets, setFacets] = useState<Record<string, string[]>>({});
  const [amenityData,setAmenityData]=useState<{scope:string;items:{code:string;name:string;count:number}[]}>();
  const [typeData,setTypeData]=useState<{scope:string;counts:Record<string,number>}>();
  const amenities=amenityData?.scope===facetQuery?amenityData.items:[];
  const typeCounts=typeData?.scope===facetQuery?typeData.counts:{};
  const [error, setError] = useState("");
  const [allTypes, setAllTypes] = useState(false);
  const knownTypes = [...new Set([...(facets.propertyType ?? []).map(propertyTypeKey), ...(fields.get("types") ?? "").split(",").filter(Boolean)])];
  const beds = [...new Set([...(facets.bedrooms ?? []).map(n => Number(n) >= 5 ? "5+" : n), ...fields.getAll("bedrooms")])].sort();
  const property = kind === "properties";
  const budget = property || kind === "workers";
  const scope = kind === "professionals" && fields.get("scope") === "legal-vastu" ? "legal" : kind as Scope;
  const options = property ? [] : directoryFilterOptions(scope, facets).filter(({key}) => key !== "category");
  useEffect(() => {setFields(new URLSearchParams(value)); setError("");}, [value]);
  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Record<string, string[]>>("/public/" + kind + "/facets?" + facetQuery, {signal: controller.signal})
      .then((result) => {if (!controller.signal.aborted) setFacets(result);}, () => {});
    return () => controller.abort();
  }, [kind, facetQuery]);
  useEffect(()=>{
    if(!property)return;
    const controller=new AbortController();
    void apiRequest<{code:string;name:string;count:number}[]>("/public/properties/amenities?"+facetQuery,{signal:controller.signal})
      .then(items=>{if(!controller.signal.aborted)setAmenityData({scope:facetQuery,items});},()=>{});
    const params=new URLSearchParams(facetQuery);params.set("field","propertyType");params.set("limit","100");
    void (async()=>{
      const counts:Record<string,number>={};let cursor:number|null=0;
      do {
        params.set("cursor",String(cursor));
        const page=await apiRequest<{counts:Record<string,number>;next:number|null}>("/public/properties/facet-options?"+params,{signal:controller.signal});
        Object.assign(counts,page.counts);cursor=page.next;
      }while(cursor!==null&&!controller.signal.aborted);
      if(!controller.signal.aborted)setTypeData({scope:facetQuery,counts});
    })().catch(()=>{});
    return()=>controller.abort();
  },[property,facetQuery]);
  function set(key: string, value: string) {
    setFields((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value); else next.delete(key);
      if ((key === "minArea" || key === "maxArea") && value && !next.has("unit"))next.set("unit","SQFT");
      if (key === "currency" && value !== "INR") next.delete("budget");
      return next;
    });
    setError("");
  }
  function toggleValue(key:string,value:string) {
    setFields(current=>{
      const next=new URLSearchParams(current);
      if(next.getAll(key).includes(value)) next.delete(key,value); else next.append(key,value);
      return next;
    });
  }
  function budgetPrice(key:string,value:string) {
    const next=new URLSearchParams(fields);
    if(value) next.set(key,value); else next.delete(key);
    next.set("currency",defaultCurrency);
    setFields(next);setError("");
  }
  const currentValue=useRef(value),notify=useRef(onChange);
  currentValue.current=value;notify.current=onChange;
  const serialized=fields.toString();
  useEffect(()=>{
    const next=new URLSearchParams(serialized);
    if(next.has("minPrice")||next.has("maxPrice"))next.set("currency",defaultCurrency);
    for(const part of ["Price","Area"]){
      if(next.has("min"+part)&&next.has("max"+part)&&Number(next.get("min"+part))>Number(next.get("max"+part))){
        setError("Maximum "+part.toLowerCase()+" must be at least the minimum.");return;
      }
    }
    setError("");
    if(next.toString()===currentValue.current)return;
    const timer=setTimeout(()=>notify.current(next.toString()),250);
    return()=>clearTimeout(timer);
  },[serialized,defaultCurrency]);
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();}
  const select = (key: string, label: string, choices: readonly {value: string; label: string}[]) =>
    <label key={key}>{label}<MaterialSelect value={fields.get(key) ?? ""} onChange={(event) => set(key, event.target.value)}>
      <option value="">Any</option>{choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </MaterialSelect></label>;
  const choices = (items: readonly string[]) => items.map((value) => ({value, label: displayOption(value)}));
  const number = (key: string, label: string, max = 1e15) => <label>{label}<MaterialInput type="number" min={0} max={max} step="any" value={fields.get(key) ?? ""}
    onChange={(event) => set(key, event.target.value)} /></label>;
  const groups = <>
      {property && <div className={css.intentTabs} aria-label="Listing type">{[["","All"],["SALE","Buy"],["RENT","Rent"],["LEASE","Lease"]].map(([value,label])=><button key={label} type="button" aria-pressed={intent===value} onClick={()=>onIntentChange?.(value)}>{label}</button>)}</div>}
      {property&&<div className={css.quickFlags} role="group" aria-label="Property highlights">
        {[{key:"verifiedSeller",label:"Verified seller",name:"Verified seller",Icon:BadgeCheck},
          {key:"rera",label:"RERA available",name:"RERA number available",Icon:ShieldCheck},
          {key:"featured",label:"Featured only",name:"Featured properties only",Icon:Star}].map(({key,label,name,Icon})=>
            <button key={key} type="button" data-filter={key} aria-label={name} title={name} aria-pressed={fields.get(key)==="1"} onClick={()=>set(key,fields.get(key)==="1"?"":"1")}>
              <Icon size={12} aria-hidden="true"/>{label}
            </button>)}
      </div>}
      {!property && locationFilter && <FilterGroup title="Location" initialOpen>{locationFilter?.(facets)}</FilterGroup>}
      {budget && <FilterGroup title="Budget" initialOpen>
        {property ? <BudgetRange currency={defaultCurrency} min={fields.get("minPrice") ?? ""} max={fields.get("maxPrice") ?? ""} change={budgetPrice}/> : <div className={styles.rangeFields}>{number("minPrice", "Minimum price")}{number("maxPrice", "Maximum price")}</div>}
      </FilterGroup>}
      {property && <>
        {beds.length>0 && <FilterGroup title="Bedrooms" initialOpen><div className={css.beds}>{beds.map(n=><button key={n} type="button" aria-pressed={fields.getAll("bedrooms").includes(n)} onClick={()=>toggleValue("bedrooms",n)}>{n==="0"?"Studio":n+" BHK"}</button>)}</div></FilterGroup>}
        {Object.entries({localityName:"Locality",projectName:"Project name",builderName:"Builder / Developer"}).filter(([key])=>facets[key]?.length||fields.getAll(key).length).map(([key,label])=><SearchFacet key={key+":"+facetQuery} field={key} scope={facetQuery} label={label} options={facets[key] ?? []} value={fields.getAll(key)} change={v=>toggleValue(key,v)}/>)}
        <FilterGroup title="Property type">{knownTypes.filter((type,index)=>allTypes || index<5 || (fields.get("types") ?? "").split(",").includes(type)).map((type) => <label className={styles.checkFilter} key={type}>
          <MaterialInput type="checkbox" value={type} checked={(fields.get("types") ?? "").split(",").includes(type)} onChange={(event) => {
            const current = (fields.get("types") ?? "").split(",").filter(Boolean);
            set("types", (event.target.checked ? [...current, type] : current.filter((item) => item !== type)).join(","));
          }} /> <span className={css.optionLabel}>{displayOption(type)}</span>
          {typeCounts[type]!==undefined&&<small className={css.optionCount} aria-label={`${typeCounts[type]} listings`}>{typeCounts[type]}</small>}
        </label>)}
        {knownTypes.length > 5 && <MuiButton className={styles.expandTypes} type="button" aria-expanded={allTypes} onClick={()=>setAllTypes(!allTypes)}>{allTypes ? "Show fewer types" : "Show all property types"}</MuiButton>}</FilterGroup>
        <FilterGroup title="Possession">
        {select("construction", "Construction status", choices(facets.construction ?? []))}
        <label>Possession by<MaterialInput type="date" value={fields.get("possessionBy")??""} onChange={e=>set("possessionBy",e.target.value)}/></label></FilterGroup>
        <FilterGroup title="Amenities">{propertyAmenityFields.map(({key, label, options}) => select(key, label, options.filter(o=>facets[key]?.includes(o.value))))}
        {amenities.length>0&&<div className={css.includedAmenities}><span>Included amenities</span><PropertyOptionPicker type="amenities" compact aria-label="Included amenities" available={amenities.map(item=>[item.code,item.name])} counts={Object.fromEntries(amenities.map(item=>[item.code,item.count]))} values={(fields.get("amenity")??"").split(",").filter(Boolean)} onChange={values=>set("amenity",values.join(","))}/></div>}</FilterGroup>
        <FilterGroup title="More filters">
        {select("postedBy", "Listed by", [{value: "OWNER", label: "Property Owner"}, {value: "DEALER", label: "Property Dealer"}, {value: "BUILDER", label: "Builder"}].filter(o=>facets.postedBy?.includes(o.value)))}
        </FilterGroup>
        <FilterGroup title="Area"><div className={css.areaRange}>{(["minArea","maxArea"] as const).map((key,index)=><label key={key}>{index?"Maximum area":"Minimum area"}<div>
          <input type="number" min={0} max={1e9} step="any" aria-label={index?"Maximum area":"Minimum area"} value={fields.get(key)??""} onChange={e=>set(key,e.target.value)}/>
          <select aria-label={(index?"Maximum":"Minimum")+" area unit"} value={fields.get("unit")||"SQFT"} onChange={e=>set("unit",e.target.value)}>
            {AREA_UNITS.map(unit=><option key={unit} value={unit}>{unit.toLowerCase()}</option>)}
          </select></div></label>)}</div></FilterGroup>
      </>}

      {options.map(({key,label,options},i) => <FilterGroup key={key} title={label} initialOpen={i === 0}>
        <div className={styles.facetOptions}>
          {[{value:"",label:"Any"}, ...options].map(option => <label key={option.value}>
            <input type="radio" name={key} checked={(fields.get(key) ?? "") === option.value} onChange={() => set(key,option.value)}/>{option.label}
          </label>)}
        </div>
      </FilterGroup>)}
      {error && <p role="alert">{error}</p>}
    </>;
  return <PropertyFilterPanel count={[...new URLSearchParams(value).keys()].filter(key=>key!=="currency").length} reset={()=>{setFields(new URLSearchParams());setError("");clearAll?.();}}>
    <form onSubmit={submit}><div className={css.filterScroll}>{groups}</div>

    </form>
  </PropertyFilterPanel>;
}
