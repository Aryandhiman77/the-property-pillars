"use client";

import {useEffect} from "react";
import {useSiteLocation} from "@/features/location/site-location";
import {currencyForCountry} from "@/config/listing-geography";
import "flag-icons/css/flag-icons.min.css";
import styles from "./location-currency.module.css";

export function useLocationCurrency(countryCode?:string){
  const {place}=useSiteLocation();
  const country=(place?.countryCode||countryCode||"IN").toUpperCase();
  return {country,currency:currencyForCountry(country)||"INR"};
}

export function LocationCurrency({countryCode,name,value,onChange,label="Currency",id}:{
  countryCode?:string;name?:string;value?:string;onChange?:(currency:string)=>void;label?:string;id?:string;
}){
  const {country,currency}=useLocationCurrency(countryCode);
  useEffect(()=>{if(onChange&&value!==currency)onChange(currency);},[currency,value,onChange]);
  const symbol=new Intl.NumberFormat("en",{style:"currency",currency,currencyDisplay:"narrowSymbol"}).formatToParts(0).find(part=>part.type==="currency")?.value||currency;
  return <span id={id} className={styles.currency} role="group" aria-label={label} title="Currency is set by the selected location">
    <span className={`fi fi-${country.toLowerCase()}`} aria-hidden="true"/><span>{symbol} {currency}</span>
    {name&&<input type="hidden" name={name} value={currency}/>}
  </span>;
}
