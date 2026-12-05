"use client";

import {useEffect,useState} from "react";
import Slider from "@mui/material/Slider";
import {LocationCurrency} from "@/components/ui/location-currency";
import styles from "./market-search.module.css";

export function MobileBudgetRange({min,max,currency,countryCode,intent,propertySearch,locale,error,onChange}:{
  min:string;max:string;currency:string;countryCode:string;intent:string;propertySearch:boolean;locale:string;error?:string;
  onChange:(min:string,max:string)=>void;
}){
  const base=currency==="INR"?(propertySearch?(intent==="RENT"||intent==="LEASE"?500000:50000000):1000000):(propertySearch?(intent==="RENT"||intent==="LEASE"?25000:10000000):100000);
  const scope=`${currency}:${intent}:${propertySearch}`;
  const [scale,setScale]=useState({scope,cap:base});
  // Expand for restored budgets; moving a thumb must never shrink its own scale.
  const cap=Math.max(base,scale.scope===scope?scale.cap:0,Number(min)||0,Number(max)||0);
  useEffect(()=>{setScale({scope,cap});},[scope,cap]);
  const amount=(position:number)=>Math.round(position/1000*cap);
  const position=(value:number)=>Math.max(0,Math.min(1000,Math.max(0,value)/cap*1000));
  const format=(value:number)=>new Intl.NumberFormat(currency==="INR"&&locale==="en"?"en-IN":locale,{style:"currency",currency,notation:"compact",maximumFractionDigits:1}).format(value);
  const lower=Math.min(cap,Math.max(0,Number(min)||0)),upper=max?Math.max(lower,Math.min(cap,Number(max)||0)):cap;
  return <section className={styles.mobileBudget} aria-label="Budget range">
    <div className={styles.budgetHeading}><strong>Budget</strong><LocationCurrency countryCode={countryCode} label="Budget currency"/></div>
    <div className={styles.budgetAmounts}><span>Min <strong>{format(lower)}</strong></span><span>Max <strong>{max?format(upper):"No limit"}</strong></span></div>
    <Slider size="small" min={0} max={1000} step={1} value={[position(lower),position(upper)]} disableSwap
      getAriaLabel={index=>index===0?"Minimum budget":"Maximum budget"}
      getAriaValueText={(value,index)=>index===1&&value===1000?"No limit":format(amount(value))}
      valueLabelDisplay="auto" valueLabelFormat={(value,index)=>index===1&&value===1000?"No limit":format(amount(value))}
      onChange={(_,value)=>{if(Array.isArray(value))onChange(value[0]===0?"":String(amount(value[0])),value[1]===1000?"":String(amount(value[1])));}}/>
    {error&&<p className={styles.budgetError} role="alert">{error}</p>}
  </section>;
}
