"use client";
import {useEffect, useRef, useState} from "react";
import {countryName} from "@/config/listing-geography";
import {apiRequest} from "@/lib/api/client";
import {useSiteLocation} from "@/features/location/site-location";
import {usePincodeLookup} from "@/features/address/use-pincode-lookup";
import type {Option} from "@/features/profiles/controls";
import {MapPinInput} from "@/features/marketplace/property-map";
import {WizardField} from "./wizard-fields";
import {str, type Data, type Errors} from "./wizard-model";
import styles from "./wizard.module.css";

type Selection = {items:Option[];address:string;latitude?:number;longitude?:number;postalCode?:string};
export function ProjectLocation({values, errors, known, change, remember, apply}: {
  values:Data;errors:Errors;known:Option[];change:(key:string,value:unknown)=>void;remember:(option:Option)=>void;apply:(patch:Data)=>void;
}) {
  const {place} = useSiteLocation();
  const [pin,setPin]=useState(""),[message,setMessage]=useState(""),[resolving,setResolving]=useState(false);
  const current=useRef({values,apply,remember});current.current={values,apply,remember};
  const generation=useRef(0), mounted=useRef(true);
  const automaticCountry=useRef<string|undefined>(undefined), countryEdited=useRef(false);
  useEffect(()=>{mounted.current=true;const requests=generation;return()=>{mounted.current=false;requests.current++;};},[]);
  const code=known.find(option=>option.id===values.countryId)?.code || place?.countryCode || "IN";
  useEffect(()=>{
    if(countryEdited.current || (values.countryId && values.countryId!==automaticCountry.current) || values.stateId || values.cityId || values.postalCode)return;
    const controller=new AbortController();
    const code=place?.countryCode||"IN";
    void apiRequest<{items:Option[]}>("/profiles/masters?"+new URLSearchParams({kind:"COUNTRY",q:countryName(code)||code}),{signal:controller.signal}).then(({items})=>{
      const option=items.find(item=>item.code===code);
      const latest=current.current.values;
      if(!controller.signal.aborted&&option&&!countryEdited.current&&(!latest.countryId||latest.countryId===automaticCountry.current)&&!latest.stateId&&!latest.cityId&&!latest.postalCode){
        automaticCountry.current=option.id;
        current.current.remember(option);current.current.apply({countryId:option.id});
      }
    }).catch(()=>{});
    return()=>controller.abort();
  },[place?.countryCode,values.countryId,values.stateId,values.cityId,values.postalCode]);
  function install(selection:Selection, postal=false) {
    countryEdited.current=true;
    selection.items.forEach(remember);
    const patch:Data={countryId:null,stateId:null,cityId:null,localityId:null,localityName:null};
    for(const option of selection.items)if(option.kind)patch[option.kind.toLowerCase()+"Id"]=option.id;
    patch.localityName=selection.items.find(option=>option.kind==="LOCALITY")?.name??null;
    if(!postal)patch.address=selection.address;
    if(selection.postalCode)patch.postalCode=selection.postalCode;
    if(!postal&&selection.latitude!=null&&selection.longitude!=null){patch.latitude=selection.latitude;patch.longitude=selection.longitude;}
    apply(patch);
  }
  const lookup=usePincodeLookup(code==="IN"?pin:"",{onResolved:location=>{
    const request=generation.current;
    setResolving(true);setMessage("");
    void apiRequest<Selection>("/profiles/places/resolve",{method:"POST",body:{countryCode:"IN",state:location.state,city:location.city,locality:location.area||undefined,postalCode:location.pincode}}).then(result=>{
      if(!mounted.current||request!==generation.current||current.current.values.postalCode!==location.pincode)return;
      install(result,true);setMessage("Country, state, city and locality filled from your PIN code. Please check the address.");
    }).catch(failure=>{if(mounted.current&&request===generation.current)setMessage(failure.message);}).finally(()=>{if(mounted.current&&request===generation.current)setResolving(false);});
  }});
  const field={values,errors,known,remember,change:(key:string,value:unknown)=>{
    if(key==="countryId")countryEdited.current=true;
    if(["countryId","stateId","cityId","localityId"].includes(key)){generation.current++;setPin("");setMessage("");setResolving(false);}
    if(key==="postalCode"){
      generation.current++;setMessage("");setResolving(false);
      const next=code==="IN"?String(value).replace(/\D/g,"").slice(0,6):String(value);
      countryEdited.current=true;
      if(code==="IN"&&next!==str(values.postalCode))apply({postalCode:next,stateId:null,cityId:null,localityId:null,localityName:null,latitude:null,longitude:null,mapSourceUrl:""});
      else change(key,next);
      setPin(next);return;
    }
    change(key,value);
    if(["countryId","stateId","cityId"].includes(key))apply({localityName:null});
  }};
  return <>
    <div className={styles.grid}>
      <WizardField {...field} name="countryId" label="Country" required master="COUNTRY"/>
      <WizardField {...field} name="postalCode" label={code==="IN"?"PIN code":"Postal / ZIP code"} placeholder={code==="IN"?"e.g. 134003":"Enter postal / ZIP code"} help="For an Indian PIN code, enter all six digits to fill the country, state, city and locality automatically. Check the result and add your complete site address."/>
      {(lookup.status!=="idle"||message||resolving)&&<p className={styles.hint+" "+styles.wide} role="status">{resolving?"Filling location fields…":message||lookup.message}</p>}
      <WizardField {...field} name="stateId" label="State or region" required master="STATE" parent={str(values.countryId)} disabled={!values.countryId}/>
      <WizardField {...field} name="cityId" label="City" required master="CITY" parent={str(values.stateId)} disabled={!values.stateId}/>
      <WizardField {...field} name="localityName" label="Locality" placeholder="Enter sector, neighbourhood or area" help="Type the sector, neighbourhood or area of this project directly." values={{...values,localityName:values.localityName??(values.localityId?(known.find(option=>option.id===values.localityId)?.name??(values.locality as Option|undefined)?.name):"")??""}} change={(_key,value)=>apply({localityName:value,localityId:null})}/>
      <WizardField {...field} name="address" label="Complete project address" placeholder="Building, street, sector and site address"/>
      <div className={styles.wide}><MapPinInput label="Project location" compact value={typeof values.latitude==="number"&&typeof values.longitude==="number"?{latitude:values.latitude,longitude:values.longitude,sourceUrl:str(values.mapSourceUrl)||undefined}:null}
        onChange={pin=>apply({latitude:pin?.latitude??null,longitude:pin?.longitude??null,mapSourceUrl:pin?.sourceUrl??""})}/></div>
    </div>
  </>;
}
