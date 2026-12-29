"use client";


import {useEffect, useId, useState, type ComponentProps} from "react";
import {apiRequest} from "@/lib/api/client";
import {SearchDropdown} from "@/components/ui/search-dropdown";
import {usePincodeLookup} from "../address/use-pincode-lookup";
import {exactPlaceCity, localityChoices, type PlaceOption} from "./place-options";

export function PlaceField({kind, country, region, city, cityId, postalCode = "", value, onChange, ...attrs}: {
  kind: "state" | "city" | "locality";
  country: string;
  region: string;
  city: string;
  cityId?: string;
  postalCode?: string;
  value: string;
  onChange: (value: string, option?: PlaceOption) => void;
} & Pick<ComponentProps<"input">, "aria-invalid" | "aria-describedby" | "name" | "required">) {
  const id = useId();
  const [result, setResult] = useState<{scope: string; items: PlaceOption[]; status: "loading" | "ready" | "error"}>({scope: "", items: [], status: "ready"});
  const [active, setActive] = useState(false);
  const [attempt,setAttempt]=useState(0);
  const disabled = !country || (kind === "city" && country === "IN" && !region) || (kind === "locality" && !city);
  const scope = JSON.stringify([country, kind, region, city, cityId, postalCode, value]);
  const postal = usePincodeLookup(active && kind === "locality" && country === "IN" && !disabled ? postalCode : "");
  const catalogueOptions = result.scope === scope ? result.items : [];
  const options = kind === "locality" ? localityChoices(catalogueOptions, postal.location, country, city, region, value) : catalogueOptions;
  const unavailable = result.scope === scope && result.status === "error" && !options.length
    || kind === "locality" && postal.status === "error" && !options.length;
  const loading = active && !disabled && (result.scope !== scope || result.status === "loading" || postal.status === "loading");
  useEffect(() => {
    if (!active || disabled) return;
    const abort = new AbortController();
    const params = new URLSearchParams({country, kind, q: kind === "state" ? "" : value});
    if (kind === "city" && region) params.set("state", region);
    setResult({scope, items: [], status: "loading"});
    const timer = window.setTimeout(() => {
      const load = async () => {
        if (kind === "locality") {
          let resolvedId = cityId;
          if (!resolvedId) {
            const cityQuery = new URLSearchParams({country, kind: "city", state: region, q: city});
            const cities = await apiRequest<PlaceOption[]>("/locations/places?" + cityQuery, {signal: abort.signal});
            resolvedId = exactPlaceCity(cities, city)?.id;
          }
          if (!resolvedId) return [];
          params.set("cityId", resolvedId);
        }
        return apiRequest<PlaceOption[]>("/locations/places?" + params, {signal: abort.signal});
      };
      void load().then(items => {
        if (!abort.signal.aborted) setResult({scope, items, status: "ready"});
      }, () => {if (!abort.signal.aborted) setResult({scope, items: [], status: "error"});});
    }, 180);
    return () => {abort.abort(); window.clearTimeout(timer);};
  }, [country, kind, region, city, cityId, postalCode, value, active, disabled, attempt, scope]);

  return <><SearchDropdown id={id} name={attrs.name} label={kind==="state"?"State or region":kind==="city"?"City":"Area or locality"}
    value={value} options={options.map(o=>({value:o.name,label:o.name}))} freeText={kind!=="state"}
    disabled={disabled} invalid={Boolean(attrs["aria-invalid"])} describedBy={attrs["aria-describedby"]}
    onOpen={()=>setActive(true)} onQueryChange={kind==="state"?undefined:text=>onChange(text)}
    query={kind==="state"?undefined:value} loading={loading} failed={unavailable} onRetry={()=>{setAttempt(n=>n+1);postal.retry();}}
    onChange={name=>onChange(name,options.find(o=>o.name===name))}/>
    {unavailable && <small>Suggestions unavailable. You can enter the name.</small>}
  </>;
}
