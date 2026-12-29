"use client";

import {useEffect} from "react";
import {listingCurrencyCodes} from "@the-property-pillar/contracts";
import {useSiteLocation} from "@/features/location/site-location";
import {currencyForCountry} from "@/config/listing-geography";
import "flag-icons/css/flag-icons.min.css";
import styles from "./location-currency.module.css";

export function useLocationCurrency(countryCode?:string){
  const {place}=useSiteLocation();
  const country=(countryCode||place?.countryCode||"IN").toUpperCase();
  return {country,currency:currencyForCountry(country)||"INR"};
}

export function LocationCurrency({countryCode,name,value,onChange,label="Currency",id,editable=false}:{
  countryCode?:string;name?:string;value?:string;onChange?:(currency:string)=>void;label?:string;id?:string;editable?:boolean;
}){
  const {country,currency:locationCurrency}=useLocationCurrency(countryCode);
  const currency=editable&&value&&/^[A-Z]{3}$/.test(value)?value:locationCurrency;
  useEffect(()=>{if(onChange&&value!==currency)onChange(currency);},[currency,value,onChange]);
  const symbol=new Intl.NumberFormat("en",{style:"currency",currency,currencyDisplay:"narrowSymbol"}).formatToParts(0).find(part=>part.type==="currency")?.value||currency;
  return <span id={id} className={styles.currency} role="group" aria-label={label} title={editable?"Choose the price currency. Amounts are not converted automatically.":"Currency is set by the selected location"}>
    {!editable&&<span className={`fi fi-${country.toLowerCase()}`} aria-hidden="true"/>}{editable?<><span aria-hidden="true">{symbol}</span><select aria-label={label} name={name} value={currency} onChange={event=>onChange?.(event.target.value)}>{!(listingCurrencyCodes as readonly string[]).includes(currency)&&<option value={currency}>Saved: {currency}</option>}{listingCurrencyCodes.map(code=><option key={code} value={code}>{code}</option>)}</select></>:<span>{symbol} {currency}</span>}
    {!editable&&name&&<input type="hidden" name={name} value={currency}/>}
  </span>;
}
