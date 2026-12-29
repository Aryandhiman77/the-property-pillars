"use client";

import {useEffect,useRef,useState} from "react";
import Slider from "@mui/material/Slider";
import {BadgeCheck,ChevronDown,Image as ImageIcon,Search,Star,Truck,X} from "lucide-react";
import {FilterContainer} from "@/features/marketplace/filter-container";
import {apiRequest} from "@/lib/api/client";
import styles from "./material-filters.module.css";
import {catalogueKey,catalogueMatches,materialBrowseGroups,materialGroupLabel} from "@the-property-pillar/contracts";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {readSearchLocation} from "@/features/location/discovery-location";
import {CityDiscoveryControl} from "@/features/location/city-discovery-control";

type Option={value:string;label:string;count:number};
type Group={key:string;label:string;unit?:string|null;items:Option[];selected?:Option[];next:number|null};
type Stats={total:number;featured:number;verifiedSeller:number;hasPhotos:number;deliveryAvailable:number;minPrice:number|null;maxPrice:number|null;minOrder:number|null;maxOrder:number|null;currency:string};
type Facets={groups:Group[];stats:Stats};
const spec=(value:string)=>{try{return JSON.parse(value) as {id:string;value:string};}catch{return null;}};
const values=(params:URLSearchParams,key:string)=>key.startsWith("spec:")?params.getAll("mSpec").flatMap(raw=>{const s=spec(raw);return s?.id===key.slice(5)?[s.value]:[];}):params.getAll(key);

function FacetGroup({group,scope,selected,toggle,categoryLabels}:{group:Group;scope:string;selected:string[];toggle:(value:string)=>void;categoryLabels?:Map<string,string>}){
  const chips=["mUnit","mPricing","mAvailability"].includes(group.key)||/\bcolou?r\b/i.test(group.label);
  const [search,setSearch]=useState(""),[position,setPosition]=useState({key:"",cursor:0});
  const [page,setPage]=useState<{key:string;cursor:number;items:Option[];next:number|null}>(),[error,setError]=useState(""),[retry,setRetry]=useState(0);
  const key=scope+"|"+search.trim(),cursor=position.key===key?position.cursor:0;
  const remote=Boolean(search.trim())||cursor>0;
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    if(!remote)return;
    const controller=new AbortController();setLoading(true);setError("");
    const timer=setTimeout(()=>{
      const params=new URLSearchParams(scope);params.set("field",group.key);params.set("search",search.trim());params.set("cursor",String(cursor));
      void apiRequest<{items:Option[];next:number|null}>("/public/materials/facet-options?"+params,{signal:controller.signal}).then(result=>{
        if(controller.signal.aborted)return;
        setPage(previous=>({key,cursor,next:result.next,items:cursor>0?[...new Map([...(previous?.key===key?previous.items:group.items),...result.items].map(item=>[item.value,item])).values()]:result.items}));
      }).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    },search?200:0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[scope,group.key,group.items,key,cursor,remote,search,retry]);
  const current=page?.key===key?page:undefined;
  const listed=remote?(current?.items||(!search?group.items:[])):group.items,next=remote?current?.next:group.next;
  const items=(!search?[...new Map([...(group.selected||[]),...listed].map(item=>[item.value,item])).values()]:listed).filter(item=>group.key!=="mCategory"||!categoryLabels||categoryLabels.has(catalogueKey(item.value))||selected.some(value=>catalogueKey(value)===catalogueKey(item.value))).map(item=>group.key==="mCategory"?{...item,label:categoryLabels?.get(catalogueKey(item.value))||item.label}:item);
  return <details className={styles.group} open={chips||["mCategory","mBrand"].includes(group.key)||undefined}>
    <summary><span>{group.label}{selected.length>0&&<small> ({selected.length})</small>}</span><ChevronDown size={14} aria-hidden="true"/></summary>
    {!chips&&<label className={styles.search}><Search size={14} aria-hidden="true"/><input type="search" aria-label={"Search "+group.label} placeholder={"Search "+group.label.toLowerCase()} value={search} onChange={e=>{setSearch(e.target.value);setPosition({key:"",cursor:0});}}/></label>}
    <div className={`${styles.options} ${chips?styles.chips:""}`} tabIndex={0} aria-label={group.label+" options"} aria-busy={loading} onScroll={e=>{
      const node=e.currentTarget;if(!loading&&next!=null&&node.scrollHeight-node.scrollTop-node.clientHeight<35)setPosition({key,cursor:next});
    }}>{items.map(item=>{const checked=selected.some(value=>group.key.startsWith("spec:")?value===item.value:value.toLowerCase()===item.value.toLowerCase());return chips
      ?<button key={item.value} type="button" aria-pressed={checked} onClick={()=>toggle(item.value)}><span>{item.label}</span><small aria-label={item.count+" listings"}>{item.count}</small></button>
      :<label key={item.value}><input type="checkbox" checked={checked} onChange={()=>toggle(item.value)}/><span>{item.label}</span><small aria-label={item.count+" listings"}>{item.count}</small></label>;})}
      {loading&&<small role="status">Loading options…</small>}
      {error&&<small role="alert">Could not load options. <button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></small>}
      {!loading&&!error&&!items.length&&<small>No matching options.</small>}
    </div>
  </details>;
}

export function MaterialFilters({value,context,currency,query,onChange,reset,contextFilters=[]}:{value:string;context:string;currency:string;query:string;onChange:(value:string)=>void;reset:()=>void;contextFilters?:{key:string;label:string;clear:()=>void}[]}){
  const [fields,setFields]=useState(()=>new URLSearchParams(value)),[facets,setFacets]=useState<Facets>(),[failure,setFailure]=useState(""),[loading,setLoading]=useState(true),[version,reload]=useState(0);
  const [resetVersion,setResetVersion]=useState(0),[facetCategory,setFacetCategory]=useState("");
  const current=useRef(value),notify=useRef(onChange);current.current=value;notify.current=onChange;
  const selectedLabels=useRef(new Map<string,string>());
  useEffect(()=>{setFields(new URLSearchParams(value));},[value]);
  const serialized=fields.toString();
  const invalidNumber=["minPrice","maxPrice"].some(key=>fields.has(key)&&(!Number.isFinite(Number(fields.get(key)))||Number(fields.get(key))<0||Number(fields.get(key))>1e15));
  const invalid=invalidNumber?"value":fields.has("minPrice")&&fields.has("maxPrice")&&Number(fields.get("minPrice"))>Number(fields.get("maxPrice"))?"Price":undefined;
  useEffect(()=>{
    if(invalid||serialized===current.current)return;
    const timer=setTimeout(()=>notify.current(serialized),250);return()=>clearTimeout(timer);
  },[serialized,invalid]);
  const request=new URLSearchParams(context);for(const [key,entry] of new URLSearchParams(value))if(!["mTax","mQuantity","minOrder","maxOrder"].includes(key))request.append(key,entry);request.set("priceCurrency",currency);
  if((request.has("minPrice")||request.has("maxPrice")||request.get("sort")?.startsWith("price-"))&&!request.has("currency"))request.set("currency",currency);
  const scope=request.toString();
  const catalogue=useCatalogue("materials",{country:readSearchLocation(new URLSearchParams(context))?.countryCode});
  const selectedCategoryKeys=[...request.getAll("category"),...fields.getAll("mCategory")];
  const selectedParents=(catalogue.items||[]).filter(row=>row.kind==="MATERIAL_CATEGORY"&&selectedCategoryKeys.some(value=>catalogueMatches(row,value)));
  const selectedChild=catalogue.items?.find(row=>row.kind==="MATERIAL_SUBCATEGORY"&&row.id===fields.get("subcategoryId"));
  const parentId=selectedParents.length===1?selectedParents[0]?.id:selectedParents.length===0?selectedChild?.parentId:undefined;
  const subcategories=(catalogue.items||[]).filter(row=>row.kind==="MATERIAL_SUBCATEGORY"&&row.parentId===parentId);
  const categoryLabels=catalogue.items?new Map(catalogue.items.filter(row=>row.kind==="MATERIAL_CATEGORY").flatMap(row=>[row.id,row.code,row.name,...row.aliases].map(value=>[catalogueKey(value),row.label] as const))):undefined;
  const categoryKey=[request.get("materialGroup")??"",...request.getAll("mCategory"),...request.getAll("category")].sort().join("|");
  useEffect(()=>{
    const controller=new AbortController();setLoading(true);setFailure("");
    void apiRequest<Facets>("/public/materials/filter-facets?"+scope,{signal:controller.signal}).then(result=>{
      if(controller.signal.aborted)return;
      for(const group of result.groups){selectedLabels.current.set(group.key,group.label);for(const item of [...group.items,...group.selected||[]])selectedLabels.current.set(group.key+":"+item.value,item.label);}
      setFacets(result);setFacetCategory(categoryKey);
    }).catch(e=>{if(!controller.signal.aborted)setFailure(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[scope,version,categoryKey]);
  function set(key:string,value:string){setFields(current=>{
    const next=new URLSearchParams(current);if(value!=="")next.set(key,value);else next.delete(key);
    if(key==="materialGroup")for(const dependent of ["mCategory","subcategoryId","mBrand","mUnit","mPricing","mSupplier","mSpec","minPrice","maxPrice","currency"])next.delete(dependent);
    if(key==="minPrice"||key==="maxPrice"){if(next.has("minPrice")||next.has("maxPrice"))next.set("currency",currency);else next.delete("currency");}
    return next;
  });}
  function toggle(key:string,value:string){setFields(current=>{
    const next=new URLSearchParams(current),field=key.startsWith("spec:")?"mSpec":key,entry=key.startsWith("spec:")?JSON.stringify({id:key.slice(5),value}):value;
    const existing=next.getAll(field).find(value=>field==="mSpec"?value===entry:value.toLowerCase()===entry.toLowerCase());
    if(existing!==undefined)next.delete(field,existing);else next.append(field,entry);
    if(key==="mCategory")for(const dependent of ["subcategoryId","mBrand","mUnit","mPricing","mSupplier","mSpec","minPrice","maxPrice","currency"])next.delete(dependent);
    if(key==="mUnit")for(const dependent of ["minPrice","maxPrice","currency"])next.delete(dependent);
    return next;
  });}
  const groups=(facetCategory===categoryKey?facets?.groups||[]:[]).filter(group=>!["mTax","mDelivery","mQuantity"].includes(group.key)),stats=facetCategory===categoryKey?facets?.stats:undefined;
  const symbol=new Intl.NumberFormat("en",{style:"currency",currency}).formatToParts(0).find(part=>part.type==="currency")?.value||currency;
  const active=[...fields].filter(([key])=>!["currency","mTax","mQuantity","minOrder","maxOrder"].includes(key)),count=active.length+(query.trim()?1:0)+contextFilters.length;
  const priceMax=Math.max(stats?.maxPrice||1,Number(fields.get("maxPrice"))||0,Number(fields.get("minPrice"))||0,1);
  const flags=[{key:"mDelivery",stat:"deliveryAvailable",label:"Delivery available",Icon:Truck,always:true},{key:"featured",stat:"featured",label:"Featured",Icon:Star,always:true},{key:"verifiedSeller",stat:"verifiedSeller",label:"Verified supplier",Icon:BadgeCheck,always:false},{key:"hasPhotos",stat:"hasPhotos",label:"With photos",Icon:ImageIcon,always:false}] as const;
  const fieldGroups=new Map(groups.map(group=>[group.key,group]));
  for(const [key,raw] of active){
    const s=key==="mSpec"?spec(raw):null,field=s?"spec:"+s.id:key;
    if((key.startsWith("m")&&!["materialGroup","minPrice","maxPrice","mDelivery","mSpec"].includes(key))&&!fieldGroups.has(field))fieldGroups.set(field,{key:field,label:({mCategory:"Material category",mBrand:"Brand",mUnit:"Selling unit",mAvailability:"Availability",mPricing:"Pricing type",mCity:"Location / delivery city",mSupplier:"Supplier"} as Record<string,string>)[field]||field,items:[],next:null});
  }
  return <FilterContainer count={count} reset={()=>{setFields(new URLSearchParams());setResetVersion(n=>n+1);reset();}}>
    <div className={styles.filters} aria-busy={loading}>
      <CityDiscoveryControl delivery/>
      <label>Material group<select aria-label="Material group" value={fields.get("materialGroup")||""} onChange={event=>set("materialGroup",event.target.value)}><option value="">All material groups</option>{materialBrowseGroups.map(group=><option key={group.code} value={group.code}>{group.label}</option>)}</select></label>
      <div className={styles.flags} aria-label="Material highlights">{flags.filter(flag=>flag.always||(stats?.[flag.stat]||0)>0||fields.has(flag.key)).map(({key,stat,label,Icon})=><button type="button" key={key} aria-pressed={fields.getAll(key).includes("1")} onClick={()=>set(key,fields.getAll(key).includes("1")?"":"1")}><Icon size={12} aria-hidden="true"/>{label}<small>{stats?.[stat]??0}</small></button>)}</div>
      {contextFilters.length>0&&<div className={styles.selected} aria-label="Material search location">{contextFilters.map(filter=><button key={filter.key} type="button" onClick={filter.clear} aria-label={"Remove "+filter.label}>{filter.label}<X size={11} aria-hidden="true"/></button>)}</div>}
      {active.length>0&&<div className={styles.selected} aria-label="Selected material filters">{active.map(([key,raw])=>{
        const s=key==="mSpec"?spec(raw):null,field=s?"spec:"+s.id:key,value=s?.value||raw;
        const categoryLabel=key==="materialGroup"?materialGroupLabel(value):["mCategory","subcategoryId"].includes(key)?catalogue.items?.find(row=>catalogueMatches(row,value))?.label||(key==="subcategoryId"?"Selected subcategory":undefined):undefined;
         const optionLabel=categoryLabel||selectedLabels.current.get(field+":"+value)||value;
        const label=field.startsWith("spec:")?`${selectedLabels.current.get(field)||"Specification"}: ${optionLabel}`:categoryLabel||selectedLabels.current.get(field+":"+value)||({featured:"Featured",verifiedSeller:"Verified supplier",hasPhotos:"With photos"} as Record<string,string>)[key]||(key==="mDelivery"?(value==="1"?"Delivery available":"Delivery unavailable"):key==="mQuantity"?`Min. order: ${value}`:["minPrice","maxPrice"].includes(key)?`${key==="minPrice"?"Min":"Max"} ${symbol}${value}`:["minOrder","maxOrder"].includes(key)?`${key==="minOrder"?"Min":"Max"} order: ${value}`:key==="mSupplier"?"Selected supplier":key==="place"?spec(raw)?.value||"Selected location":value);
        return <button type="button" key={key+raw} aria-label={"Remove "+label} onClick={()=>{if(key==="mSpec")toggle(field,value);else if(key==="materialGroup")set(key,"");else if(key==="place"||key.startsWith("m")&&!key.startsWith("min")&&!key.startsWith("max"))toggle(key,value);else set(key,"");}}>{label}<X size={11} aria-hidden="true"/></button>;
      })}</div>}
      {loading&&!facets&&<p role="status">Loading material filters…</p>}
      {failure&&<p role="alert">Could not load filters. <button type="button" onClick={()=>reload(n=>n+1)}>Retry</button></p>}
      {[...fieldGroups.values()].filter(group=>group.key!=="mSupplier").sort((a,b)=>{const rank=(key:string)=>key==="mCity"?0:key==="mCategory"?1:key==="mBrand"?4:key.startsWith("spec:")?5:key==="mUnit"?6:key==="mAvailability"?7:8;return rank(a.key)-rank(b.key);}).map(group=><FacetGroup key={group.key+resetVersion} group={group} scope={scope} selected={values(fields,group.key)} toggle={value=>toggle(group.key,value)} categoryLabels={categoryLabels}/>)}
      {(subcategories.length>0||fields.has("subcategoryId"))&&<details className={styles.group} open><summary><span>Subcategory</span><ChevronDown size={14} aria-hidden="true"/></summary><label><select aria-label="Material subcategory" value={fields.get("subcategoryId")||""} onChange={event=>set("subcategoryId",event.target.value)}><option value="">All subcategories</option>{subcategories.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}{fields.has("subcategoryId")&&!subcategories.some(row=>row.id===fields.get("subcategoryId"))&&<option value={fields.get("subcategoryId")!}>Saved subcategory</option>}</select></label></details>}
      {(stats?.minPrice!=null||fields.has("minPrice")||fields.has("maxPrice"))&&<details className={styles.group} open><summary><span>Selling price</span><ChevronDown size={14} aria-hidden="true"/></summary>
        <small className={styles.hint}>Prices in {currency}, per selling unit. Choose exactly one selling unit to filter or sort prices. Price-on-request materials remain available without a price filter.</small>
        <fieldset disabled={fields.getAll("mUnit").length!==1} style={{border:0,padding:0,margin:0,minWidth:0}}>
        <div className={styles.range}>{["minPrice","maxPrice"].map((key,i)=><label key={key}>{i?"Maximum":"Minimum"}<span><b aria-hidden="true">{symbol}</b><input type="number" aria-label={i?"Maximum selling price":"Minimum selling price"} min={0} step="any" max={1e15} placeholder={i?"Any":"0"} value={fields.get(key)||""} onChange={e=>set(key,e.target.value)}/></span></label>)}</div>
        <Slider className={styles.slider} sx={{width:"calc(100% - 18px)",marginInline:"9px",color:"var(--market-accent-ink,#174b59)","& .MuiSlider-thumb":{width:14,height:14}}} getAriaLabel={i=>i?"Maximum selling price slider":"Minimum selling price slider"} min={0} max={priceMax} step={priceMax>100?1:.01} value={[Math.min(Number(fields.get("minPrice"))||0,priceMax),fields.has("maxPrice")?Math.min(Number(fields.get("maxPrice")),priceMax):priceMax]} onChange={(_,value)=>{
          if(!Array.isArray(value))return;setFields(current=>{const next=new URLSearchParams(current);next.set("minPrice",String(value[0]));next.set("maxPrice",String(value[1]));next.set("currency",currency);return next;});
        }}/>
        </fieldset>
      </details>}
      {[...fieldGroups.values()].filter(group=>group.key==="mSupplier").map(group=><FacetGroup key={group.key+resetVersion} group={group} scope={scope} selected={values(fields,group.key)} toggle={value=>toggle(group.key,value)}/>)}
      {invalid&&<p role="alert">{invalid==="value"?"Enter a valid non-negative amount or quantity.":`Maximum ${invalid==="Price"?"price":"order quantity"} must be at least the minimum.`}</p>}
      {!loading&&!failure&&!groups.length&&!active.length&&<p>No material filters available yet.</p>}
    </div>
  </FilterContainer>;
}
