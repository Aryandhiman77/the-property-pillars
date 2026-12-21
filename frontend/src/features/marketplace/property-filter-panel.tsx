"use client";

import {useEffect, useState, type ReactNode} from "react";
import {ChevronDown, Search} from "lucide-react";
import {FilterContainer} from "./filter-container";
import {apiRequest} from "@/lib/api/client";
import {PriceAmountInput} from "@/components/ui/price-amount-input";
import {formatCompactPrice} from "@the-property-pillar/contracts";
import css from "./listing-results.module.css";

export function SearchFacet({label, options, value, change, field, scope=""}: {label:string; options:string[]; value:string[]; change:(value:string)=>void;field?:string;scope?:string}) {
  const [search,setSearch] = useState("");
  const [cursor,setCursor]=useState(0),[page,setPage]=useState<{key:string;cursor:number;items:string[];counts:Record<string,number>;next:number|null}>(),[failure,setFailure]=useState(false),[retry,setRetry]=useState(0);
  const requestKey=JSON.stringify([field,scope,search.trim()]);
  useEffect(()=>{
    if(!field)return;
    const controller=new AbortController();setFailure(false);
    const timer=setTimeout(()=>{
      const params=new URLSearchParams(scope);
      params.set("field",field);params.set("q",search.trim());params.set("cursor",String(cursor));
      void apiRequest<{items:string[];counts?:Record<string,number>;next:number|null}>("/public/properties/facet-options?"+params,{signal:controller.signal}).then(data=>{
        if(!controller.signal.aborted)setPage(previous=>({...data,key:requestKey,cursor,counts:{...(cursor&&previous?.key===requestKey?previous.counts:{}),...data.counts},
          items:cursor&&previous?.key===requestKey?[...new Set([...previous.items,...data.items])]:data.items}));
      },()=>{if(!controller.signal.aborted)setFailure(true);});
    },search?200:0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[requestKey,cursor,field,scope,search,retry]);
  const current=page?.key===requestKey?page:undefined;
  const loading=Boolean(field)&&!failure&&current?.cursor!==cursor;
  const filtered = field ? current?.items ?? (search?[]:options.slice(0,20)) :
    [...new Set([...value, ...options])].filter(option => option.toLowerCase().includes(search.trim().toLowerCase())).slice(0,20);
  return <details open className={css.group}><summary className={css.filterHeading}><span>{label}</span><ChevronDown className={css.filterChevron} size={15} aria-hidden="true"/></summary><div>
    <label className={css.search}><Search size={15}/><input type="search" aria-label={"Search " + label} placeholder={"Search " + label.toLowerCase()} value={search} onChange={e=>{setSearch(e.target.value);setCursor(0);}}/></label>
    <div className={css.options} aria-busy={loading} onScroll={event=>{
      const list=event.currentTarget;
      if(!loading&&current?.next!=null&&list.scrollHeight-list.scrollTop-list.clientHeight<35)setCursor(current.next);
    }}>{filtered.map(option => <label key={option}><input type="checkbox" checked={value.includes(option)} onChange={()=>change(option)}/><span className={css.optionLabel}>{option}</span>
      {current?.counts[option]!==undefined&&<small className={css.optionCount} aria-label={`${current.counts[option]} listings`}>{current.counts[option]}</small>}</label>)}
    {loading&&<small role="status">Loading options…</small>}
    {failure&&<small role="alert">Options unavailable. <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></small>}
    {!loading&&!failure&&!filtered.length && <small>{search ? "No matching options" : "No options available"}</small>}</div>
  </div></details>;
}

export function BudgetRange({currency,min,max,change}: {currency:string;min:string;max:string;change:(key:string,value:string)=>void}) {
  const scale = currency==="INR" ? 100000 : 1;
  const end = Math.max(currency==="INR"?250:1000000,Number(min)/scale,Number(max)/scale);
  const low=Number(min)/scale, high=max?Number(max)/scale:end;
  const suffix=currency==="INR"?"₹ lakh":currency;
  return <div className={css.budget}>
    <div className={css.amounts}>{(["minPrice","maxPrice"] as const).map((key,i)=><label key={key}>{i?"Max":"Min"} price
      <PriceAmountInput label={i?"Maximum budget":"Minimum budget"} value={i?max:min} currency={currency} placeholder={i?"Any":"0"} onChange={value=>change(key,value)}/></label>)}</div>
    <div className={css.sliders} style={{backgroundImage:`linear-gradient(to right,#dae5e5 ${low/end*100}%,#18475a ${low/end*100}%,#18475a ${high/end*100}%,#dae5e5 ${high/end*100}%)`}}>
      <input type="range" aria-label={"Minimum price in "+suffix} min={0} max={end} step="any" value={low} onChange={e=>change("minPrice",String(Math.round(Math.min(+e.target.value,high)*scale)))}/>
      <input type="range" aria-label={"Maximum price in "+suffix} min={0} max={end} step="any" value={high} onChange={e=>change("maxPrice",String(Math.round(Math.max(+e.target.value,low)*scale)))}/>
    </div><div className={css.ends}><span>{formatCompactPrice(0,currency)}</span><span>{formatCompactPrice(end*scale,currency)}</span></div>
  </div>;
}

export function PropertyFilterPanel({count,reset,resetHref,children}:{count:number;reset?:()=>void;resetHref?:string;children:ReactNode}) {
  return <FilterContainer count={count} reset={reset} resetHref={resetHref} className={css.panel}>{children}</FilterContainer>;
}
