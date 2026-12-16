"use client";
import Autocomplete from "@mui/material/Autocomplete";
import TextField from "@mui/material/TextField";
import {useEffect,useState} from "react";
import {apiRequest} from "@/lib/api/client";
import {useSiteLocation} from "@/features/location/site-location";

export type ServedLocation={kind:"state"|"city"|"locality"|"project";value:string;context:string;country:string;id:string|null};
const key=(item:ServedLocation)=>JSON.stringify([item.kind,item.value,item.context,item.country,item.id]);
const emptyLocations:ServedLocation[]=[];
export function ServedLocations({value,onChange,label}:{value:unknown;onChange:(value:ServedLocation[])=>void;label:string}) {
  const selected=Array.isArray(value)?value as ServedLocation[]:emptyLocations;
  const [query,setQuery]=useState(""),[options,setOptions]=useState<ServedLocation[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState("");
  const {place}=useSiteLocation();
  useEffect(()=>{
    setOptions([]);setError("");
    if(query.trim().length<2){setLoading(false);return;}
    const controller=new AbortController();
    setLoading(true);
    const timer=setTimeout(()=>void apiRequest<(Omit<ServedLocation,"kind">&{kind:ServedLocation["kind"]|"listing"})[]>("/public/properties/suggestions?"+new URLSearchParams({
      q:query.trim(),directory:"properties",...(place?.countryCode?{preferred:place.countryCode}:{}),
    }),{signal:controller.signal}).then(items=>setOptions(items.filter((item):item is ServedLocation=>item.kind!=="listing")),()=>{
      if(!controller.signal.aborted)setError("Locations unavailable. Please try again.");
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);}),250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query,place?.countryCode]);
  return <Autocomplete multiple options={options} value={selected} loading={loading} filterOptions={items=>items}
    isOptionEqualToValue={(a,b)=>key(a)===key(b)} getOptionLabel={item=>item.value}
    inputValue={query} onInputChange={(_,value,reason)=>{if(reason==="input"||reason==="clear")setQuery(value);}}
    onChange={(_,items)=>{onChange(items);setQuery("");}}
    noOptionsText={query.trim().length<2?"Type a city, locality, state or project":"No matching locations"}
    renderOption={(props,item)=>{const {key:unused,...rest}=props;void unused;return <li {...rest} key={key(item)}><span>{item.value}<small style={{display:"block"}}>{[item.context,item.country,item.kind].filter(Boolean).join(" · ")}</small></span></li>;}}
    renderInput={params=><TextField {...params} label={label} placeholder="Search city, locality, state or project" error={Boolean(error)} helperText={error||undefined}/>}/>;
}
