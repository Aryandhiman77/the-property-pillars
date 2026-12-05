"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {MapPin} from "lucide-react";
import type {ProfileField} from "@the-property-pillar/contracts";
import {useSiteLocation} from "@/features/location/site-location";
import {countryName} from "@/config/listing-geography";
import {apiRequest} from "@/lib/api/client";
import type {Option,Profile,Values} from "./controls";
import styles from "./profiles.module.css";

export function BuilderMarkets({fields,values,profile,renderField,apply}:{
  fields:ProfileField[];values:Values;profile:Profile;renderField:(field:ProfileField)=>ReactNode;
  apply:(defaults:Values,options:Option[])=>void;
}) {
  const {place}=useSiteLocation();
  const [country,setCountry]=useState<Option>(),[note,setNote]=useState("");
  const current=useRef({values,profile,apply});current.current={values,profile,apply};
  const officeCountry=String(profile.values.country??"");
  useEffect(()=>{
    const controller=new AbortController();
    async function defaults(){
      const {profile}=current.current;
      const selected=(key:string)=>profile.selected.find(o=>o.id===String(profile.values[key]??""));
      async function find(kind:string,q:string,parentId?:string){
        const params=new URLSearchParams({kind,q});if(parentId)params.set("parentId",parentId);
        return (await apiRequest<{items:Option[]}>("/profiles/masters?"+params,{signal:controller.signal})).items;
      }
      const country=place?.countryCode
        ? (await find("COUNTRY",countryName(place.countryCode)??place.countryCode)).find(o=>o.code===place.countryCode)
        : selected("country");
      if(!country){setCountry(undefined);setNote("Select your country, then choose the states and cities you serve.");return;}
      const options=[country],existing=current.current.values;
      const changed=!Array.isArray(existing.countries)||existing.countries.length!==1||existing.countries[0]!==country.id;
      const patch:Values=changed?{countries:[country.id],states:[],cities:[]}:{};
      const exact=(items:Option[],name:string)=>items.find(o=>o.name.toLowerCase()===name.toLowerCase());
      const officeState=selected("state");
      let state=officeState?.parentId===country.id?officeState:undefined;
      if(place?.state)state=exact(await find("STATE",place.state,country.id),place.state)??state;
      if(state){
        options.push(state);
        if(changed||!Array.isArray(existing.states)||!existing.states.length)patch.states=[state.id];
        const officeCity=selected("city");
        let city=officeCity?.parentId===state.id?officeCity:undefined;
        if(place?.city)city=exact(await find("CITY",place.city,state.id),place.city)??city;
        const states=patch.states??existing.states;
        if(city&&Array.isArray(states)&&states.includes(state.id)){
          options.push(city);
          if(changed||!Array.isArray(existing.cities)||!existing.cities.length)patch.cities=[city.id];
        }
      }
      if(controller.signal.aborted)return;
      setCountry(country);setNote("Your country follows your location. Choose the states and cities where you operate.");
      current.current.apply(patch,options);
    }
    void defaults().catch(()=>{if(!controller.signal.aborted){setCountry(undefined);setNote("Location could not be loaded. Select your country below.");}});
    return()=>controller.abort();
  },[profile.id,officeCountry,place?.countryCode,place?.state,place?.city]);
  return <><p className={styles.marketLocation}><MapPin size={17} aria-hidden="true"/>{country?.name&&<strong>{country.name}</strong>}<span>{note||"Finding your market location…"}</span></p>
    {fields.map(field=>field.key==="countries"&&country?<div key={field.key} className={styles.field} id="profile-field-countries">
      <div className={styles.fieldLabel}><label htmlFor="builder-market-country">Country</label></div>
      <input id="builder-market-country" aria-label="Country" value={country.name} readOnly/>
      <small>Based on your location</small>
    </div>:renderField(field))}</>;
}
