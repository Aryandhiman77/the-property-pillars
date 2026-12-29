"use client";

import {MaterialInput, MaterialSelect} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";
import {useEffect,useState} from "react";
import type {SpecificationDefinition,SpecificationValue} from "@the-property-pillar/contracts";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {MasterSelect,type Option} from "@/features/profiles/controls";
import {apiRequest} from "@/lib/api/client";
import styles from "./materials.module.css";
import {Layers} from "lucide-react";
import {materialBrowseGroups} from "@the-property-pillar/contracts";

const customType: Option = {id:"__other__", name:"Other"};
type Selection = {category:(Option & {materialGroup?:string})|null;subcategory:Option|null;unit:Option|null};
type Props = {
  fields:Record<string,string|number|boolean>;
  update:(key:string,value:string)=>void;
  values:Record<string,SpecificationValue>;
  onChange:(values:Record<string,SpecificationValue>)=>void;
  errors:Record<string,string>;
  presentation?:"default"|"listing";
};
export function ProductFields({fields,update,values,onChange,errors,presentation="default"}:Props){
  const guest = useMarketplaceAuth()?.state === "guest";
  const [items,setItems]=useState<SpecificationDefinition[]>([]);
  const [selected,setSelected]=useState<Selection>({category:null,subcategory:null,unit:null});
  const [loading,setLoading]=useState(false);
  const [failure,setFailure]=useState("");
  const [retry,setRetry]=useState(0);
  const [otherCategory,setOtherCategory]=useState<Option>();
  const [groupChoice,setGroupChoice] = useState<string|null>(fields.category && !fields.materialGroup ? null : String(fields.materialGroup || ""));
  const group = groupChoice ?? selected.category?.materialGroup ?? "";
  const customSubcategory = fields.subcategoryId === customType.id || (!fields.subcategoryId && Boolean(fields.subcategoryOther));
  useEffect(()=>{
    const controller=new AbortController();
    const query=new URLSearchParams({kind:"MATERIAL_CATEGORY",q:"OTHER"});
    if(fields.countryCode)query.set("country",String(fields.countryCode));
    void apiRequest<{items:Option[]}>("/catalogue/options?"+query,{signal:controller.signal}).then(page=>{
      if(!controller.signal.aborted)setOtherCategory(page.items.find(row=>row.code==="OTHER"));
    }).catch(()=>{if(!controller.signal.aborted)setOtherCategory(undefined);});
    return ()=>controller.abort();
  },[fields.countryCode,guest,retry]);

  const params=new URLSearchParams({category:String(fields.category||""),subcategoryId:customSubcategory?"":String(fields.subcategoryId||""),unit:String(fields.unit||"")}).toString();
  useEffect(()=>{
    const c=new AbortController();
    setLoading(true);setFailure("");
    (async()=>{
      const found=await apiRequest<Selection>("/material-catalog/selection?"+params,{signal:c.signal});
      const query=new URLSearchParams({categoryId:found.category?.id??""});
      if(found.subcategory)query.set("subcategoryId",found.subcategory.id);
      const definitions=found.category?await apiRequest<SpecificationDefinition[]>("/material-catalog/specifications?"+query,{signal:c.signal}):[];
      if(!c.signal.aborted){
        setSelected(found);setItems(definitions);
        setGroupChoice(previous=>previous ?? found.category?.materialGroup ?? "");
      }
    })().catch(()=>{if(!c.signal.aborted)setFailure("Could not load catalogue choices.")}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
    return ()=>c.abort();
  },[params,retry,guest]);
  function change(id:string,v:SpecificationValue|undefined){const next={...values};if(v===undefined)delete next[id];else next[id]=v;onChange(next);}
  function resetCategory() {
    setSelected(old=>({...old,category:null,subcategory:null}));
    for(const key of ["category","subcategoryId","categoryOther","subcategoryOther"])update(key,"");
    setItems([]);
    onChange({});
  }
  const picker=(key:"category"|"subcategory"|"unit",label:string,kind:"MATERIAL_CATEGORY"|"MATERIAL_SUBCATEGORY"|"MATERIAL_UNIT")=>{
    const field=key==="subcategory"?"subcategoryId":key;
    const choose=(o?:Option)=>{
       if(o?.id && (o.id===selected[key]?.id || (key==="subcategory"&&customSubcategory&&o.id===customType.id)))return;
       setSelected(old=>({...old,[key]:o??null,...(key==="category"?{subcategory:null}:{})}));update(field,(key==="subcategory"?o?.id:o?.code)??"");
       if(key==="category"){
         update("materialGroup",group);update("subcategoryId","");update("subcategoryOther","");update("categoryOther","");
         setItems([]);onChange({});
       }
       if(key==="subcategory"){
         update("subcategoryOther","");
         onChange(Object.fromEntries(Object.entries(values).filter(([k])=>items.some(d=>d.id===k&&!d.subcategoryId))));
       }
    };
    const id="material-"+field, errorId=errors[field]?id+"-error":undefined;
    return <div><label htmlFor={id}>{label}{key!=="subcategory"&&<b> *</b>}</label><MasterSelect id={id} errorId={errorId} kind={kind} label={label}
        country={String(fields.countryCode||"")||undefined} materialGroup={key==="category"?group||undefined:undefined} endpoint={guest?"/material-catalog/options":undefined} parent={key==="subcategory"?selected.category?.id:undefined}
        extraOption={key==="subcategory"?customType:key==="category"&&group?otherCategory:undefined}
        disabled={key==="subcategory"&&(!selected.category||loading)} selected={selected[key]?[selected[key]!]:[]} value={key==="subcategory"&&customSubcategory?customType.id:selected[key]?.id} onChange={(_,o)=>choose(o)}/>
      {errors[field]&&<small id={errorId} role="alert">{errors[field]}</small>}</div>
  };
  return <fieldset className={presentation==="listing"?styles.catalogue:styles.panel}><legend>{presentation==="listing"&&<Layers size={26} aria-hidden="true"/>}<span>Catalogue &amp; specifications{presentation==="listing"&&<small>Classify your product and add core specifications for better discovery.</small>}</span></legend><div className={styles.grid}>
    <label>Material group<MaterialSelect aria-label="Material group" value={group} onChange={event=>{
      resetCategory();
      setGroupChoice(event.target.value);
      update("materialGroup",event.target.value);
    }}><option value="">All groups</option>{materialBrowseGroups.map(row=><option key={row.code} value={row.code}>{row.label}</option>)}</MaterialSelect></label>
    {picker("category","Material category","MATERIAL_CATEGORY")}
    {fields.category==="OTHER"&&<label>Specify material category <b>*</b><MaterialInput value={String(fields.categoryOther||"")} maxLength={120} onChange={e=>update("categoryOther",e.target.value)} aria-invalid={Boolean(errors.categoryOther)}/>{errors.categoryOther&&<small role="alert">{errors.categoryOther}</small>}</label>}
    {picker("subcategory","Product type / subcategory","MATERIAL_SUBCATEGORY")}
    {customSubcategory&&<label>Specify product type / subcategory <b>*</b><MaterialInput value={String(fields.subcategoryOther||"")} maxLength={120} onChange={e=>update("subcategoryOther",e.target.value)} aria-invalid={Boolean(errors.subcategoryOther)}/>{errors.subcategoryOther&&<small role="alert">{errors.subcategoryOther}</small>}</label>}
    {picker("unit","Selling unit","MATERIAL_UNIT")}
    {loading&&<p role="status">Loading specifications…</p>}{failure&&<p role="alert">{failure} <MuiButton type="button" onClick={()=>setRetry(r=>r+1)}>Retry</MuiButton></p>}
    {!loading&&!failure&&items.map(d=>{
      const value=values[d.id];const key="specifications."+d.id;
      const input={id:key,name:key,"aria-invalid":!!errors[key],"aria-describedby":errors[key]?key+"-error":undefined};
      let control;
      if(d.fieldType==="DROPDOWN"||d.fieldType==="BOOLEAN"){
        const options=d.fieldType==="BOOLEAN"?["Yes","No"]:d.options;
        const displayed=value===undefined?"":typeof value==="boolean"?(value?"Yes":"No"):String(value);
        control=<MaterialSelect {...input} value={displayed} onChange={e=>change(d.id,e.target.value===""?undefined:d.fieldType==="BOOLEAN"?e.target.value==="Yes":e.target.value)}><option value="">Select</option>{options.map(o=><option key={o}>{o}</option>)}</MaterialSelect>;
      }else if(d.fieldType==="MULTI_SELECT"){
        const chosen=Array.isArray(value)?value:[];
        control=<div className={styles.choices} role="group" aria-label={d.name}>{d.options.map(o=><label key={o}><MaterialInput type="checkbox" checked={chosen.includes(o)} onChange={e=>{const next=e.target.checked?[...chosen,o]:chosen.filter(v=>v!==o);change(d.id,next.length?next:undefined)}}/>{o}</label>)}</div>;
      }else if(d.fieldType==="RANGE"){
        const range=value&&typeof value==="object"&&!Array.isArray(value)?value:undefined;
        control=<div className={styles.range}>{(["min","max"] as const).map(k=><MaterialInput type="number" step="any" key={k} aria-label={d.name+" "+k} placeholder={k} value={range?.[k]??""} onChange={e=>{if(e.target.value==="")change(d.id,undefined);else {const n=Number(e.target.value);change(d.id,{min:range?.min??n,max:range?.max??n,[k]:n})}}}/>)}</div>;
      }else{
        const numeric=d.fieldType!=="TEXT";
        control=<MaterialInput {...input} type={numeric?"number":"text"} step={d.fieldType==="NUMBER"?1:"any"} value={typeof value==="number"||typeof value==="string"?value:""} onChange={e=>change(d.id,e.target.value===""?undefined:numeric?Number(e.target.value):e.target.value)}/>;
      }
      return <div key={d.id}><label htmlFor={key}>{d.name}{d.unit?" ("+d.unit+")":""}{d.required?" *":""}</label>{control}{errors[key]&&<small id={key+"-error"} role="alert">{errors[key]}</small>}</div>;
    })}
  </div></fieldset>;
}
