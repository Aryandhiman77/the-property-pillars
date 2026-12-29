"use client";
import {useEffect,useRef,useState} from "react";
import {ChevronDown,Star,StarHalf} from "lucide-react";
import {FilterContainer} from "@/features/marketplace/filter-container";
import type {ResultFilters} from "@/features/marketplace/result-filters";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {readSearchLocation} from "@/features/location/discovery-location";
import {catalogueKey,currencySymbol,workerTradeGroups,workerTradeGroup,workerRateBases} from "@the-property-pillar/contracts";
import {CityDiscoveryControl} from "@/features/location/city-discovery-control";
import {Skeleton} from "@/components/ui/loading-skeleton";
import css from "./worker-filters.module.css";

export function WorkerFilters({value,onChange,facetQuery,clearAll,defaultCurrency="INR"}:ResultFilters){
 const fields=new URLSearchParams(value),selected=fields.getAll("trade"),currency=fields.get("currency")||defaultCurrency;
 const [categorySearch,setCategorySearch]=useState(""),[hoverRating,setHoverRating]=useState<number|null>(null);
 const catalogue=useCatalogue("TRADE",{country:readSearchLocation(new URLSearchParams(facetQuery))?.countryCode});
 const loading=!catalogue.items&&!catalogue.error,failed=Boolean(catalogue.error);
 const menu=useRef<HTMLDetailsElement>(null),rating=Number(fields.get("rating"))||0,preview=hoverRating??rating;
useEffect(()=>{
  if(!new URLSearchParams(value).has("travel"))return;
  const next=new URLSearchParams(value);next.delete("travel");onChange(next.toString());
 },[value,onChange]);
 useEffect(()=>{
  const close=(event:PointerEvent)=>{if(event.target instanceof Node&&!menu.current?.contains(event.target)&&menu.current)menu.current.open=false;};
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"&&menu.current){menu.current.open=false;menu.current.querySelector("summary")?.focus();}};
  document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);
  return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};
 },[]);
 function set(key:string,entry:string){const next=new URLSearchParams(value);if(entry)next.set(key,entry);else next.delete(key);onChange(next.toString());}
 function toggleCategory(entry:string){const next=new URLSearchParams(value),row=categories.find(category=>category.value===entry),current=selected.find(value=>row?.keys.some(key=>catalogueKey(key)===catalogueKey(value)));if(current)next.delete("trade",current);else next.append("trade",entry);onChange(next.toString());}
 function rate(key:string,entry:string){const next=new URLSearchParams(value);if(entry)next.set(key,entry);else next.delete(key);if(next.has("minPrice")||next.has("maxPrice")||next.has("rateBasis")){next.set("currency",currency);if(!next.has("rateBasis"))next.set("rateBasis","Daily");}else next.delete("currency");onChange(next.toString());}
 const available=(catalogue.items??[]).filter(row=>!fields.get("tradeGroup")||workerTradeGroup(row.code)?.code===fields.get("tradeGroup")).map(row=>({value:row.id,label:row.label,keys:[row.id,row.code,row.name,...row.aliases]}));
 const selectedLabels=selected.map(value=>available.find(row=>row.keys.some(key=>catalogueKey(key)===catalogueKey(value)))?.label??value);
 const categories=[...available,...selected.filter(value=>!available.some(row=>row.keys.some(key=>catalogueKey(key)===catalogueKey(value)))).map(value=>({value,label:value,keys:[value]}))].filter(row=>[row.label,...row.keys].some(label=>label.toLowerCase().includes(categorySearch.toLowerCase())));
 return <FilterContainer reset={clearAll} count={[...fields].filter(([key])=>key!=="currency"&&key!=="travel").length}>
  <div className={css.filters}>
   <CityDiscoveryControl/>
   <label>Skill group<select aria-label="Worker skill group" value={fields.get("tradeGroup")??""} onChange={event=>{const next=new URLSearchParams(value);next.delete("trade");if(event.target.value)next.set("tradeGroup",event.target.value);else next.delete("tradeGroup");onChange(next.toString());}}><option value="">All skill groups</option>{workerTradeGroups.filter(group=>catalogue.items?.some(row=>workerTradeGroup(row.code)?.code===group.code)).map(group=><option key={group.code} value={group.code}>{group.name}</option>)}</select></label>
   <fieldset><legend>Categories</legend>
    <details className={css.categoryMenu} ref={menu}><summary aria-label="Choose work categories"><span>{selected.length?selected.length===1?selectedLabels[0]:selected.length+" categories selected":"All categories"}</span><ChevronDown size={16}/></summary>
     <div className={css.categoryOptions}><input type="search" aria-label="Search work categories" placeholder="Search categories" value={categorySearch} onChange={event=>setCategorySearch(event.target.value)}/>
      <div className={css.categoryChoices} role="group" aria-label="Work categories">{categories.map(trade=><label key={trade.value}><input type="checkbox" checked={selected.some(value=>trade.keys.some(key=>catalogueKey(key)===catalogueKey(value)))} onChange={()=>toggleCategory(trade.value)}/><span>{trade.label}</span></label>)}{loading?<span role="status" aria-label="Loading categories"><Skeleton/><Skeleton/><Skeleton/></span>:failed?<small role="alert">Categories could not be loaded. <button type="button" onClick={catalogue.retry}>Retry</button></small>:!categories.length&&<small>No matching categories.</small>}</div>
      {selected.length>0&&<button type="button" onClick={()=>{const next=new URLSearchParams(value);next.delete("trade");onChange(next.toString());}}>Clear selection</button>}
     </div>
    </details>
   </fieldset>
   <div className={css.chips} aria-label="Worker availability">{[["AVAILABLE","Available"],["BUSY","Busy"]].map(([key,label])=><button key={key} type="button" aria-pressed={fields.get("availability")===key} onClick={()=>set("availability",fields.get("availability")===key?"":key)}>{label}</button>)}</div>
   <label>Distance from selected location<select value={fields.get("radius")??""} onChange={event=>set("radius",event.target.value)}><option value="">All service areas</option>{[5,10,25,50].map(radius=><option key={radius} value={radius}>Within {radius} km</option>)}</select><small>Distances use public service-area centres.</small></label>
   <fieldset><legend>Service rate</legend><label>Compare rates per<select aria-label="Worker rate basis" value={fields.get("rateBasis")??"Daily"} onChange={event=>rate("rateBasis",event.target.value)}>{workerRateBases.map(basis=><option key={basis}>{basis}</option>)}</select></label><div className={css.prices}>{["minPrice","maxPrice"].map((key,index)=><label key={key}>{index?"Maximum":"Minimum"}<span className={css.rateField}><span aria-hidden="true">{currencySymbol(currency)}</span><input type="number" aria-label={index?"Maximum service rate":"Minimum service rate"} min="0" step="any" placeholder="Any" value={fields.get(key)??""} onChange={event=>rate(key,event.target.value)}/><span>{currency}</span></span></label>)}</div><small>Only the selected currency and rate basis are compared. Contract and service quotes remain separate from hourly and daily rates.</small></fieldset>
   <label>Minimum experience<select value={fields.get("experience")??""} onChange={event=>set("experience",event.target.value)}><option value="">Any experience</option>{[1,3,5,10,15].map(years=><option key={years} value={years}>{years}+ years</option>)}</select></label>
   <fieldset><legend>Minimum rating</legend><div className={css.ratingStars} role="radiogroup" aria-label="Minimum worker rating" onMouseLeave={()=>setHoverRating(null)}>{[1,2,3,4,5].map(stars=><label key={stars} title={stars+" stars and above"} onMouseEnter={()=>setHoverRating(stars)}><input type="radio" name="worker-rating" aria-label={stars+" stars and above"} checked={rating===stars} onChange={()=>set("rating",String(stars))} onFocus={()=>setHoverRating(stars)} onBlur={()=>setHoverRating(null)}/>{preview>stars-1&&preview<stars?<StarHalf size={25} fill="currentColor"/>:<Star size={25} fill={stars<=preview?"currentColor":"none"}/>}</label>)}</div><div className={css.ratingCaption}><small aria-live="polite">{rating?rating+"+ stars":"Any rating"}</small>{rating>0&&<button type="button" onClick={()=>set("rating","")}>Clear rating</button>}</div></fieldset>
  </div>
 </FilterContainer>;
}
