"use client";
import {businessSpecialisationLabels} from "@the-property-pillar/contracts";
import {useEffect, useState} from "react";
import {BadgeCheck, ChevronDown, Search, Star} from "lucide-react";
import {apiRequest} from "@/lib/api/client";
import {PropertyFilterPanel} from "./property-filter-panel";
import {displayOption} from "@/features/home/search-scopes";
import styles from "./dealer-filters.module.css";
import {CityDiscoveryControl} from "@/features/location/city-discovery-control";

type Facets = Record<string, unknown> & {_counts?: Record<string, Record<string, number>>};
const labels: Record<string, string> = {city:"City",locality:"Service area / locality",specialization:"Specializations",propertyType:"Property type",experience:"Minimum experience",state:"State / region",rera:"Agent RERA",hasListings:"Property listings"};
function optionLabel(field: string, value: string) {
  if (field === "country" && /^[A-Z]{2}$/.test(value)) return new Intl.DisplayNames(["en"], {type: "region"}).of(value) || value;
  if (field === "intent") return ({SALE: "Buy", RENT: "Rent", LEASE: "Lease"} as Record<string, string>)[value] || displayOption(value);
  if (field === "verification") return value === "VERIFIED" ? "Verified profiles" : "Not verified";
  if (field === "featured") return "Featured dealers only";
  if (field === "rera") return "Agent registration available";
  if (field === "hasListings") return value === "1" ? "With published properties" : "No current properties";
  if (field === "experience") return value + "+ years";
  if (field === "propertyType" && ["APARTMENT", "FLAT", "APARTMENT_FLAT"].includes(value)) return "Apartment / Flat";
  return displayOption(value);
}
function DealerFacet({field, options, counts, value, change}: {field: string; options: string[]; counts: Record<string, number>; value: string[]; change: (value: string) => void}) {
  const [search, setSearch] = useState(""), [limit, setLimit] = useState(20);
  const matches = options.filter(option => optionLabel(field, option).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <details className={styles.group} open>
    <summary>{labels[field]}<ChevronDown size={14} aria-hidden="true"/></summary>
    {(field === "locality" || options.length > 5) && <label className={styles.search}><Search size={14} aria-hidden="true"/><input type="search" aria-label={`Search ${labels[field].toLowerCase()}`} placeholder={field === "locality" ? "Search locality" : `Search ${labels[field].toLowerCase()}`} value={search} onChange={event => {setSearch(event.target.value); setLimit(20);}}/></label>}
    <div className={styles.values} onScroll={event => {const list = event.currentTarget; if (list.scrollHeight - list.scrollTop - list.clientHeight < 30) setLimit(n => n + 20);}}>
      {matches.slice(0, limit).map(option => <label key={option}><input type="checkbox" checked={value.includes(option)} onChange={() => change(option)}/><span>{optionLabel(field, option)}</span><small aria-label={`${counts[option] ?? 0} dealers`}>{counts[option] ?? 0}</small></label>)}
      {!matches.length && <small>No matching options</small>}
    </div>
  </details>;
}
export function DealerFilters({value,context="", onChange, reset}: {value: string;context?:string; onChange: (value: string) => void; reset: () => void}) {
  const [facets, setFacets] = useState<Facets>({}), [error, setError] = useState(false), [attempt, setAttempt] = useState(0), [epoch, setEpoch] = useState(0);
  const fields = new URLSearchParams(value);
  const specializations=businessSpecialisationLabels("DEALER",fields.getAll("specialization"));
  fields.delete("specialization");specializations.forEach(value=>fields.append("specialization",value));
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setError(false);
      const params=new URLSearchParams(context);for(const [key,entry]of new URLSearchParams(value))params.append(key,entry);
      void apiRequest<Facets>("/public/dealers/facets?" + params, {signal: controller.signal})
        .then(result => {if (!controller.signal.aborted) setFacets(result);}, () => {if (!controller.signal.aborted) setError(true);});
    }, 250);
    return () => {clearTimeout(timer); controller.abort();};
  }, [value,context, attempt]);
  function toggle(field: string, value: string) {
    const next = new URLSearchParams(fields);
    if (next.getAll(field).includes(value)) next.delete(field, value); else next.append(field, value);
    const clear = field === "state" ? ["city", "locality", "place"] : field === "city" ? ["locality", "place"] : [];
    clear.forEach(key => next.delete(key));
    onChange(next.toString());
  }
  return <PropertyFilterPanel count={[...fields].filter(([key]) => !["q", "country"].includes(key)).length} reset={() => {setEpoch(n => n + 1); reset();}}>
    <div className={styles.filters}>
      <CityDiscoveryControl/>
      <div className={styles.chips} role="group" aria-label="Listing purpose">
        <button type="button" aria-pressed={!fields.has("intent")} onClick={() => {const next = new URLSearchParams(fields); next.delete("intent"); onChange(next.toString());}}>All</button>
        {["SALE", "RENT", "LEASE"].filter(value => (facets.intent as string[] | undefined)?.includes(value) || fields.getAll("intent").includes(value)).map(value =>
          <button key={value} type="button" aria-pressed={fields.getAll("intent").includes(value)} onClick={() => toggle("intent", value)}>{optionLabel("intent", value)}</button>)}
      </div>
      <div className={styles.chips} role="group" aria-label="Dealer highlights">
        <button type="button" aria-pressed={fields.has("featured")} onClick={() => toggle("featured", "1")}><Star size={13} aria-hidden="true"/>Featured</button>
        <button type="button" aria-pressed={fields.getAll("verification").includes("VERIFIED")} onClick={() => toggle("verification", "VERIFIED")}><BadgeCheck size={13} aria-hidden="true"/>Verified</button>
      </div>
      {Object.keys(labels).map(field => {
        const options = Array.isArray(facets[field]) ? (facets[field] as unknown[]).filter((value): value is string => typeof value === "string") : [];
        const selected = fields.getAll(field);
        return options.length || selected.length ? <DealerFacet key={field + epoch} field={field} options={[...new Set([...selected, ...options])]} counts={facets._counts?.[field] ?? {}} value={selected} change={value => toggle(field, value)}/> : null;
      })}
      {error && <p role="alert">Filter options could not load. <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button></p>}
    </div>
  </PropertyFilterPanel>;
}
