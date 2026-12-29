"use client";
import {useLocale} from "next-intl";
import Chip from "@mui/material/Chip";
import {useEffect,useState} from "react";
import {catalogueKinds,propertyTypeLabel, type MasterKind} from "@the-property-pillar/contracts";
import {SearchDropdown} from "@/components/ui/search-dropdown";
import {AmenityIcon} from "@/features/marketplace/property-extras";
import {apiRequest} from "@/lib/api/client";
import type {Option} from "./controls";
import styles from "./profiles.module.css";
type Props={id?:string;errorId?:string;kind:MasterKind;label:string;parent?:string;disabled?:boolean;multiple?:boolean;loadAll?:boolean;value:unknown;extraOption?:Option;selected?:Option[];endpoint?:string;country?:string;purpose?:string;materialGroup?:string;onChange:(value:unknown,option?:Option)=>void};
type Page={items:Option[];next:string|null};
export function MasterSelect({id,errorId,kind,label,parent,disabled,multiple,value,extraOption,selected=[],endpoint="/profiles/masters",country,purpose,materialGroup,loadAll=false,onChange}:Props){
  const [known,setKnown]=useState<Option[]>([]),[filter,setFilter]=useState<{scope:string;text:string}>();
  const [page,setPage]=useState<{key:string;cursor:string}>();
  const [result,setResult]=useState<Page&{key:string;cursor:string;failed:boolean}>(),[attempt,setAttempt]=useState(0);
  const locale=useLocale();
  const source=(catalogueKinds.some(value=>value===kind)||kind==="MATERIAL_UNIT")&&(endpoint==="/profiles/masters"||endpoint==="/material-catalog/options")?"/catalogue/options":endpoint;
  const params=new URLSearchParams({kind,locale});if(country)params.set("country",country);if(purpose)params.set("purpose",purpose);if(parent)params.set(parent.includes(",")?"parentIds":"parentId",parent);
  if(materialGroup&&kind==="MATERIAL_CATEGORY")params.set("materialGroup",materialGroup);
  const scope=params.toString(),query=filter?.scope===scope?filter.text:"";
  if(query)params.set("q",query);
  const key=params.toString(),cursor=page?.key===key?page.cursor:"";
  useEffect(()=>{
    if(disabled)return;const controller=new AbortController();
    const timer=setTimeout(async()=>{
      const p=new URLSearchParams(key);if(cursor)p.set("cursor",cursor);
      try{
        let data=await apiRequest<Page>(source+"?"+p,{signal:controller.signal});
        if(loadAll){
          const items=new Map(data.items.map(item=>[item.id,item]));
          const seen=new Set<string>();
          while(data.next && !controller.signal.aborted){
            if(seen.has(data.next)) throw Error("Repeated option cursor");
            seen.add(data.next);
            p.set("cursor",data.next);
            data=await apiRequest<Page>(source+"?"+p,{signal:controller.signal});
            for(const item of data.items) items.set(item.id,item);
          }
          data={items:[...items.values()],next:null};
        }
        if(!controller.signal.aborted)setResult(previous=>({key,cursor,failed:false,next:data.next,
          items:cursor&&previous?.key===key?[...new Map([...previous.items,...data.items].map(item=>[item.id,item])).values()]:data.items}));
      }catch{if(!controller.signal.aborted)setResult({key,cursor,failed:true,next:null,items:[]});}
    },query?180:0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[key,cursor,disabled,query,attempt,source,loadAll]);
  const current=result?.key===key?result:undefined;
  const ids=Array.isArray(value)?value.map(String):value?[String(value)]:[];
  const extra = extraOption && (!query || extraOption.name.toLowerCase().includes(query.toLowerCase())) ? [extraOption] : [];
  const choices=new Map([...known,...selected,...(current?.items??[]),...extra].map(option=>[option.id,option]));
  const loading=!disabled&&current?.cursor!==cursor;
  const displayed=[...new Map([...(current?.items??[]),...extra,...ids.flatMap(id=>choices.has(id)?[choices.get(id)!]:[])].map(o=>[o.id,o])).values()];
  const visible = kind === "PROPERTY_TYPE" ? [...new Map([...displayed,...ids.flatMap(id=>choices.has(id)?[choices.get(id)!]:[])].map(option=>[propertyTypeLabel(option.name), {...option,name:propertyTypeLabel(option.name)}])).values()] : displayed;
  return <div className={styles.picker}><SearchDropdown id={id} label={label} invalid={Boolean(errorId)} describedBy={errorId} disabled={disabled}
    placeholder={"Select "+label.toLowerCase()}
    value={multiple?"":ids[0]??""} query={query} onQueryChange={text=>{setFilter({scope,text});setPage(undefined);}}
    options={visible.filter(o=>!multiple||!ids.includes(o.id)).map(o=>({value:o.id,label:(o.label??o.name)+(o.parent?" · "+o.parent.name:"")}))}
    renderOption={kind==="AMENITY"?choice=><><AmenityIcon code={choices.get(choice.value)?.code} name={choices.get(choice.value)?.name}/>{choice.label}</>:undefined}
    loading={loading} failed={current?.failed} onRetry={()=>setAttempt(n=>n+1)} hasMore={Boolean(current?.next)}
    onLoadMore={()=>{if(!loading&&current?.next)setPage({key,cursor:current.next});}}
    onChange={key=>{const option=choices.get(key);if(option){setKnown(old=>[...old.filter(o=>o.id!==key),option]);onChange(multiple?[...ids,key]:key,option);}}}/>
    {multiple&&ids.length>0&&<div className={styles.chips}>{ids.map(key=><Chip key={key} size="small" disabled={disabled} label={choices.get(key)?.label??choices.get(key)?.name??label}
      aria-label={"Remove "+(choices.get(key)?.name??label)} onDelete={()=>onChange(ids.filter(id=>id!==key))}/>)}</div>}
  </div>;
}
