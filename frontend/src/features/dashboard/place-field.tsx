"use client";


import {useEffect, useId, useState, type ComponentProps} from "react";
import {apiRequest} from "@/lib/api/client";
import {SearchDropdown} from "@/components/ui/search-dropdown";

type PlaceOption = {id: string; name: string; region?: string};

export function PlaceField({kind, country, region, city, value, onChange, ...attrs}: {
  kind: "state" | "city" | "locality";
  country: string;
  region: string;
  city: string;
  value: string;
  onChange: (value: string, option?: PlaceOption) => void;
} & Pick<ComponentProps<"input">, "aria-invalid" | "aria-describedby" | "name" | "required">) {
  const id = useId();
  const [options, setOptions] = useState<PlaceOption[]>([]);
  const [active, setActive] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt,setAttempt]=useState(0);
  const disabled = !country || (kind === "city" && country === "IN" && !region) || (kind === "locality" && !city);
  useEffect(() => {
    if (!active || disabled) return;
    const abort = new AbortController();
    const params = new URLSearchParams({country, kind, q: kind === "state" ? "" : value});
    if (kind === "city" && region) params.set("state", region);
    if (kind === "locality") {
      if (!/^\d+$/.test(city)) return;
      params.set("cityId", city);
    }
    const timer = window.setTimeout(() => {
      void apiRequest<PlaceOption[]>("/locations/places?" + params, {signal: abort.signal}).then((items) => {
        if (!abort.signal.aborted) {setOptions(items); setUnavailable(false);}
      }, () => {if (!abort.signal.aborted) {setOptions([]); setUnavailable(true);}});
    }, 180);
    return () => {abort.abort(); window.clearTimeout(timer);};
  }, [country, kind, region, city, value, active, disabled,attempt]);

  return <><SearchDropdown id={id} name={attrs.name} label={kind==="state"?"State or region":kind==="city"?"City":"Area or locality"}
    value={value} options={options.map(o=>({value:o.name,label:o.name}))} freeText={kind!=="state"}
    disabled={disabled} invalid={Boolean(attrs["aria-invalid"])} describedBy={attrs["aria-describedby"]}
    onOpen={()=>setActive(true)} onQueryChange={kind==="state"?undefined:text=>onChange(text)}
    query={kind==="state"?undefined:value} failed={unavailable} onRetry={()=>setAttempt(n=>n+1)}
    onChange={name=>onChange(name,options.find(o=>o.name===name))}/>
    {unavailable && <small>Suggestions unavailable. You can enter the name.</small>}
  </>;
}
