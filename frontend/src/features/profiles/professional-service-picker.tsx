"use client";
import {MaterialSelect} from "@/components/ui/material-fields";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {professionalServiceGroup} from "@the-property-pillar/contracts";
import type {Option} from "./controls";

export function ProfessionalServicePicker({id,label,value,selected=[],country,onChange,invalid,describedBy,disabled}:{id?:string;label:string;value:unknown;selected?:Option[];country?:string;onChange:(value:string,option:Option)=>void;invalid?:boolean;describedBy?:string;disabled?:boolean}){
 const result=useCatalogue("PROFESSIONAL_CATEGORY",{country,purpose:"HIRE"}),entries=result.items??[];
 const current=String(value??""),saved=selected.find(option=>option.id===current||option.code===current);
 const options=[...entries,...(saved&&!entries.some(option=>option.id===saved.id)?[saved]:[])];
 const groups=new Map<string,typeof options>();for(const option of options){const group=professionalServiceGroup(option.code??option.name)?.name??"Other supported services";groups.set(group,[...(groups.get(group)??[]),option]);}
 return <div><MaterialSelect id={id} aria-label={label} aria-invalid={invalid} aria-describedby={describedBy} value={current} disabled={disabled||!result.items&&!result.error} onChange={event=>{const option=options.find(option=>option.id===event.target.value);if(option)onChange(option.id,option);}}>
   <option value="">{!result.items&&!result.error?"Loading services…":"Choose a service"}</option>
   {!saved&&current&&!entries.some(option=>option.id===current)&&<option value={current}>{current} (saved)</option>}
   {[...groups].map(([name,items])=><optgroup label={name} key={name}>{items.map(option=><option key={option.id} value={option.id}>{option.label??option.name}{option.active===false?" (saved, inactive)":""}</option>)}</optgroup>)}
  </MaterialSelect>{result.error&&<small role="alert">Services could not load. <button type="button" onClick={result.retry}>Retry</button></small>}</div>;
}
