"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {usePathname,useRouter} from "next/navigation";
import {localePrefix,unlocalizedPath} from "@the-property-pillar/contracts";
import {ChevronDown,LocateFixed,MapPin,Search,X} from "lucide-react";
import {useTranslations,useLocale} from "next-intl";
import {cityDiscoveryLabels} from "@/i18n/city-discovery-labels";
import {countryName} from "@/config/listing-geography";
import {apiRequest} from "@/lib/api/client";
import {useSiteLocation,type Place} from "./site-location";
import {pickupSearchLocation} from "./search-location-pickup";
import {changeDiscoveryLocation,readSearchLocation} from "./discovery-location";
import {useListingSearch} from "@/features/marketplace/use-listing-search";
import "flag-icons/css/flag-icons.min.css";
import css from "./site-location-picker.module.css";
import {discoveryUxLabels} from "@/i18n/discovery-ux-labels";
type Suggestion={kind:"city"|"state"|"locality";value:string;country:string;context:string;id?:string|null};
export function SiteLocationPicker({locale}:{locale:string}){
 const {place,status,locationMessage,locate,selectPlace,countryOptions}=useSiteLocation(),t=useTranslations("Site"),router=useRouter(),pathname=usePathname();
 const route=useListingSearch();
 const [listing,setListing]=useState(false),[localBusy,setLocalBusy]=useState(false),[localError,setLocalError]=useState("");
 const localRequest=useRef<AbortController|null>(null);
 const current=listing?readSearchLocation(route)||place:place;
 const cityText=cityDiscoveryLabels(useLocale());
 const ux=discoveryUxLabels(locale),suggestionId=useId();
 const [activeOption,setActiveOption]=useState(-1),[suggestionState,setSuggestionState]=useState<"idle"|"loading"|"ready"|"error">("idle"),[retrySuggestions,setRetrySuggestions]=useState(0);
 const [locating,setLocating]=useState(false);
 const ref=useRef<HTMLDetailsElement>(null),[opened,setOpened]=useState(false),[country,setCountry]=useState("IN"),[term,setTerm]=useState(""),[selected,setSelected]=useState<Suggestion|null>(null),[options,setOptions]=useState<Suggestion[]>([]);
 const label=place?.locationMode==="all"?cityText.all:[place?.city||place?.county||place?.state,countryName(place?.countryCode,countryOptions)].filter(Boolean).join(", ")||(status==="loading"?t("findingLocation"):t("chooseLocation"));
 const close=()=>{localRequest.current?.abort();if(ref.current){const restore=ref.current.contains(document.activeElement);ref.current.open=false;if(restore)ref.current.querySelector<HTMLElement>("summary")?.focus();}};
 useEffect(()=>{if(!opened)return;const frame=requestAnimationFrame(()=>ref.current?.querySelector<HTMLInputElement>('input[name="location"]')?.focus());return()=>cancelAnimationFrame(frame);},[opened]);
 useEffect(()=>()=>localRequest.current?.abort(),[pathname]);
 useEffect(()=>{
  if(!locating||status==="loading")return;
  if(status==="ready"&&place?.source==="GPS"){
   const next:Place={...place,locationMode:"city"};
   selectPlace(next);
   const kind=unlocalizedPath(pathname).split("/")[1];
   if(["properties","dealers","builders","professionals","workers","jobs","materials","projects"].includes(kind))router.push(pathname+"?"+changeDiscoveryLocation(new URLSearchParams(window.location.search),next),{scroll:false});
   close();
  }
  setLocating(false);
 },[locating,status,place,selectPlace,pathname,router]);
 useEffect(()=>{if(opened){setCountry(current?.countryCode||"IN");setTerm(current?.city||current?.county||"");setSelected(null);}},[opened,current?.city,current?.county,current?.countryCode]);
 useEffect(()=>{const open=(event:Event)=>{setListing((event as CustomEvent<{scope?:string}>).detail?.scope==="listing");setLocalError("");if(ref.current){ref.current.open=true;setOpened(true);ref.current.querySelector("input")?.focus();}};window.addEventListener("tpp:open-location-selector",open);return()=>window.removeEventListener("tpp:open-location-selector",open);},[]);
 useEffect(()=>{if(!opened)return;const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!ref.current?.contains(event.target))close();},escape=(event:KeyboardEvent)=>{if(event.key==="Escape")close();};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[opened]);
 useEffect(()=>{setOptions([]);setActiveOption(-1);setSuggestionState("idle");if(!opened||selected||term.trim().length<2)return;setSuggestionState("loading");const abort=new AbortController(),timer=setTimeout(()=>{void apiRequest<Suggestion[]>("/public/properties/suggestions?"+new URLSearchParams({q:term.trim(),country}),{signal:abort.signal}).then(rows=>{if(!abort.signal.aborted){setOptions(rows.filter(row=>["city","state","locality"].includes(row.kind)));setSuggestionState("ready");}}).catch(()=>{if(!abort.signal.aborted)setSuggestionState("error");});},180);return()=>{clearTimeout(timer);abort.abort();};},[opened,term,country,selected,retrySuggestions]);
 function choose(chosen?:Suggestion){
  if(!term.trim()&&!chosen)return;
  const city=chosen?.value||term.trim();
  const same=current?.city?.toLowerCase()===city.toLowerCase()&&current.countryCode===(chosen?.country||country);
  const retained=!chosen&&same?current:undefined;
  const previous=same&&place?.city.toLowerCase()===city.toLowerCase()&&place.countryCode===(chosen?.country||country)&&place.state===current?.state?place:undefined;
  const next:Place={...previous,city,cityId:chosen?.kind==="city"?chosen.id||undefined:retained?.cityId,locationMode:"city",county:undefined,area:chosen?.kind==="locality"?chosen.value:"",state:chosen?.kind==="state"?chosen.value:chosen?.kind==="city"?chosen.context||"":retained?.state||"",countryCode:chosen?.country||country,country:countryName(chosen?.country||country,countryOptions),source:"MANUAL",updatedAt:Date.now()};
  if(chosen?.kind==="locality")next.city=chosen.context||city;
  if(chosen?.kind==="state")next.city="";
  if(!listing)selectPlace(next);close();
  const kind=unlocalizedPath(pathname).split("/")[1];if(["properties","dealers","builders","professionals","workers","jobs","materials","projects"].includes(kind)){
    const query=changeDiscoveryLocation(new URLSearchParams(window.location.search),next);
    if(chosen?.kind==="locality")query.append("place",JSON.stringify({kind:"locality",value:chosen.value,context:chosen.context,country:chosen.country,exact:true}));
    router.push(`${localePrefix(locale)}/${kind}?${query}`,{scroll:false});
  }
 }
 function browse(event:FormEvent){
  event.preventDefault();
  const exact=(option:Suggestion)=>option.value.toLowerCase()===term.trim().toLowerCase();
  const retain=current?.cityId&&current.countryCode===country&&current.city?.toLowerCase()===term.trim().toLowerCase();
  const matches=options.filter(exact),cities=matches.filter(option=>option.kind==="city"),candidates=cities.length?cities:matches;
  if(!selected&&!retain&&candidates.length>1){setLocalError(`${cityText.select}: ${candidates.map(option=>[option.value,option.context].filter(Boolean).join(", ")).join(" · ")}`);return;}
  choose(selected??(retain?undefined:candidates[0]));
 }
 function clearLocation(){
  const next:Place={city:"",state:"",area:"",source:"MANUAL",locationMode:"all",updatedAt:Date.now()};
  if(!listing)selectPlace(next);close();
  const kind=unlocalizedPath(pathname).split("/")[1];
  if(["properties","dealers","builders","professionals","workers","jobs","materials","projects"].includes(kind))router.push(pathname+"?"+changeDiscoveryLocation(route,next),{scroll:false});
 }
 async function locateListing(){
  localRequest.current?.abort();const controller=new AbortController();localRequest.current=controller;setLocalBusy(true);setLocalError("");
  try{const next=await pickupSearchLocation(controller.signal);if(controller.signal.aborted)return;router.push(pathname+"?"+changeDiscoveryLocation(new URLSearchParams(window.location.search),next),{scroll:false});close();}
  catch(error){if(!controller.signal.aborted)setLocalError(error instanceof Error?error.message:"Choose a city or retry location pickup.");}
  finally{if(localRequest.current===controller){setLocalBusy(false);localRequest.current=null;}}
 }
 return <details ref={ref} className="market-popover market-location-menu" name="marketplace-header-menus" onToggle={event=>{setOpened(event.currentTarget.open);if(!event.currentTarget.open)localRequest.current?.abort();}}>
  <summary onClick={()=>{setListing(false);setLocalError("");}} className="market-location" aria-label={`${t("chooseLocation")} · ${label}`} title={label} data-location-status={status}><MapPin size={16}/><span aria-live="polite">{label}</span><ChevronDown size={13}/></summary>
  {opened&&<div className={`market-popover-menu ${css.panel}`} data-motion="popover"><header><strong>{t("chooseLocation")}</strong><button type="button" aria-label={t("close")} onClick={close}><X size={19}/></button></header>
   <form onSubmit={browse}><div className={css.field}><span className={css.country}><span className={`fi fi-${country.toLowerCase()}`} aria-hidden="true"/><ChevronDown size={12}/><select aria-label="Country" value={country} onChange={event=>{setCountry(event.target.value);setTerm("");setSelected(null);setLocalError("");}}>{countryOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></span><input type="search" name="location" role="combobox" aria-label="City or locality" aria-autocomplete="list" aria-expanded={options.length>0&&!selected} aria-controls={options.length?suggestionId:undefined} aria-activedescendant={options[activeOption]?suggestionId+"-"+activeOption:undefined} placeholder="Search city or locality" autoComplete="off" maxLength={120} value={term} onChange={event=>{setTerm(event.target.value);setSelected(null);setLocalError("");}} onKeyDown={event=>{
    if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();const next=activeOption<0?(event.key==="ArrowDown"?0:options.length-1):Math.max(0,Math.min(options.length-1,activeOption+(event.key==="ArrowDown"?1:-1)));setActiveOption(next);document.getElementById(suggestionId+"-"+next)?.scrollIntoView({block:"nearest"});}
    if(event.key==="Enter"&&options[activeOption]){event.preventDefault();choose(options[activeOption]);}
   }}/><button type="submit" aria-label="Use selected location"><Search size={18}/></button></div>
   {options.length>0&&!selected&&<ul id={suggestionId} role="listbox" className={css.options} aria-label="Location suggestions">{options.map((option,index)=><li role="presentation" key={option.country+option.context+option.value+option.id}><button type="button" role="option" id={suggestionId+"-"+index} aria-selected={activeOption===index} tabIndex={-1} data-active={activeOption===index||undefined} onPointerMove={()=>setActiveOption(index)} onClick={()=>choose(option)}><strong>{option.value}</strong><small>{[option.context,countryName(option.country,countryOptions)].filter(Boolean).join(", ")}</small></button></li>)}</ul>}
   {suggestionState==="loading"&&<p role="status">{ux.loadingLocations}</p>}
   {suggestionState==="ready"&&!options.length&&<p role="status">{ux.noLocations}</p>}
   {suggestionState==="error"&&<p role="alert">{ux.locationsError} <button type="button" onClick={()=>setRetrySuggestions(value=>value+1)}>{t("retry")}</button></p>}
   </form><button type="button" className={css.locate} disabled={listing?localBusy:status==="loading"} onClick={()=>{if(listing)void locateListing();else{setLocating(true);locate();}}}><LocateFixed size={17}/>{(listing?localBusy:status==="loading")?t("findingLocation"):t("useLocation")}</button>
   <button type="button" className={css.locate} onClick={clearLocation}>{cityText.all} · {cityText.clear}</button>
   {localError&&<p role="alert">{localError}</p>}{!listing&&locationMessage&&status!=="ready"&&<p role="status">{locationMessage}</p>}
  </div>}
 </details>;
}
