"use client";
import {MaterialSelect} from "@/components/ui/material-fields";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {workerTradeGroup} from "@the-property-pillar/contracts";
import type {Option} from "./controls";
export function WorkerTradePicker({id,label,value,selected,country,onChange,errorId}:{id:string;label:string;value:unknown;selected:Option[];country?:string;onChange:(value:string,option:Option)=>void;errorId?:string}){
 const result=useCatalogue("TRADE",{country,purpose:"HIRE"}),current=String(value??""),saved=selected.find(row=>row.id===current);
 const choices=[...(result.items??[]),...(saved&&!result.items?.some(row=>row.id===saved.id)?[saved]:[])];
 const groups=new Map<string,typeof choices>();for(const row of choices){const group=workerTradeGroup(row.code??row.name)?.name??"Other supported trades";groups.set(group,[...(groups.get(group)??[]),row]);}
 return <div><MaterialSelect id={id} aria-label={label} value={current} aria-invalid={!!errorId} aria-describedby={errorId} disabled={!result.items&&!result.error} onChange={event=>{const option=choices.find(row=>row.id===event.target.value);if(option)onChange(option.id,option);}}>
  <option value="">{!result.items&&!result.error?"Loading skills…":"Choose a primary skill"}</option>
  {current&&!choices.some(row=>row.id===current)&&<option value={current}>{current} (saved)</option>}
  {[...groups].map(([name,rows])=><optgroup key={name} label={name}>{rows.map(row=><option key={row.id} value={row.id}>{row.label??row.name}{row.active===false?" (saved, inactive)":""}</option>)}</optgroup>)}
 </MaterialSelect>{result.error&&<small role="alert">Skills could not load. <button type="button" onClick={result.retry}>Retry</button></small>}</div>;
}
