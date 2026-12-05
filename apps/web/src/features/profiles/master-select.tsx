"use client";
import Chip from "@mui/material/Chip";
import {useEffect,useState} from "react";
import {materialCategories,materialOptionValue,propertyTypeLabel, type MasterKind} from "@the-property-pillar/contracts";
import {SearchDropdown} from "@/components/ui/search-dropdown";
import {apiRequest} from "@/lib/api/client";
import type {Option} from "./controls";
import styles from "./profiles.module.css";
type Props={id?:string;errorId?:string;kind:MasterKind;label:string;parent?:string;disabled?:boolean;multiple?:boolean;value:unknown;selected?:Option[];onChange:(value:unknown,option?:Option)=>void};
type Page={items:Option[];next:string|null};
export function MasterSelect({id,errorId,kind,label,parent,disabled,multiple,value,selected=[],onChange}:Props){
  const [known,setKnown]=useState<Option[]>([]),[filter,setFilter]=useState<{scope:string;text:string}>();
  const [page,setPage]=useState<{key:string;cursor:string}>();
  const [result,setResult]=useState<Page&{key:string;cursor:string;failed:boolean}>(),[attempt,setAttempt]=useState(0);
  const params=new URLSearchParams({kind});if(parent)params.set(parent.includes(",")?"parentIds":"parentId",parent);
  const scope=params.toString(),query=filter?.scope===scope?filter.text:"";
  if(query)params.set("q",query);
  const key=params.toString(),cursor=page?.key===key?page.cursor:"";
  useEffect(()=>{
    if(disabled)return;const controller=new AbortController();
    const timer=setTimeout(async()=>{
      const p=new URLSearchParams(key);if(cursor)p.set("cursor",cursor);
      try{const data=await apiRequest<Page>("/profiles/masters?"+p,{signal:controller.signal});
        if(!controller.signal.aborted)setResult(previous=>({key,cursor,failed:false,next:data.next,
          items:cursor&&previous?.key===key?[...new Map([...previous.items,...data.items].map(item=>[item.id,item])).values()]:data.items}));
      }catch{if(!controller.signal.aborted)setResult({key,cursor,failed:true,next:null,items:[]});}
    },query?180:0);
    return()=>{clearTimeout(timer);controller.abort();};
  },[key,cursor,disabled,query,attempt]);
  const current=result?.key===key?result:undefined;
  const ids=Array.isArray(value)?value.map(String):value?[String(value)]:[];
  const choices=new Map([...known,...selected,...(current?.items??[])].map(option=>[option.id,option]));
  const loading=!disabled&&current?.cursor!==cursor;
  const displayed=[...new Map([...(current?.items??[]),...ids.flatMap(id=>choices.has(id)?[choices.get(id)!]:[])].map(o=>[o.id,o])).values()];
  const categories=new Map<string,Option>();
  if(kind==="MATERIAL_CATEGORY")for(const option of displayed){
    const code=materialOptionValue(materialCategories,option.code)||materialOptionValue(materialCategories,option.name)||(/^other$/i.test(option.name)?"OTHER":undefined);
    const name=materialCategories.find(category=>category.value===code)?.label??option.name,key=code??name.toLowerCase();
    if(!categories.has(key)||option.code===code)categories.set(key,{...option,name});
  }
  const visible = kind === "PROPERTY_TYPE" ? [...new Map([...displayed,...ids.flatMap(id=>choices.has(id)?[choices.get(id)!]:[])].map(option=>[propertyTypeLabel(option.name), {...option,name:propertyTypeLabel(option.name)}])).values()] : kind==="MATERIAL_CATEGORY"?[...categories.values()]:displayed;
  return <div className={styles.picker}><SearchDropdown id={id} label={label} invalid={Boolean(errorId)} describedBy={errorId} disabled={disabled}
    placeholder={"Select "+label.toLowerCase()}
    value={multiple?"":ids[0]??""} query={query} onQueryChange={text=>{setFilter({scope,text});setPage(undefined);}}
    options={visible.filter(o=>!multiple||!ids.includes(o.id)).map(o=>({value:o.id,label:o.name+(o.parent?" · "+o.parent.name:"")}))}
    loading={loading} failed={current?.failed} onRetry={()=>setAttempt(n=>n+1)} hasMore={Boolean(current?.next)}
    onLoadMore={()=>{if(!loading&&current?.next)setPage({key,cursor:current.next});}}
    onChange={key=>{const option=choices.get(key);if(option){setKnown(old=>[...old.filter(o=>o.id!==key),option]);onChange(multiple?[...ids,key]:key,option);}}}/>
    {multiple&&ids.length>0&&<div className={styles.chips}>{ids.map(key=><Chip key={key} size="small" disabled={disabled} label={choices.get(key)?.name??label}
      aria-label={"Remove "+(choices.get(key)?.name??label)} onDelete={()=>onChange(ids.filter(id=>id!==key))}/>)}</div>}
  </div>;
}
