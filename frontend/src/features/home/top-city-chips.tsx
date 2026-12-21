"use client";
import {useEffect,useState} from "react";
import {apiRequest} from "@/lib/api/client";
import styles from "./market-search.module.css";
type City={city:string;country:string;state:string};
export function TopCityChips({selected,onSelect}:{selected:string[];onSelect:(city:City)=>void}){
 const [cities,setCities]=useState<City[]>([]);
 useEffect(()=>{const abort=new AbortController();void apiRequest<City[]>("/public/properties/top-cities",{signal:abort.signal}).then(setCities).catch(()=>{});return()=>abort.abort();},[]);
 if(!cities.length)return null;
 return <section className={styles.topCityChips} aria-label="Explore cities"><h2>Explore cities</h2><div>{cities.map(city=><button type="button" key={city.country+city.state+city.city} aria-pressed={selected.includes(city.country+":"+city.city)} onClick={()=>onSelect(city)}>{city.city}</button>)}</div></section>;
}
