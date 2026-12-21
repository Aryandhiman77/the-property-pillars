"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {usePathname,useRouter} from "next/navigation";
import {localePrefix,unlocalizedPath} from "@the-property-pillar/contracts";
import {ChevronDown,LocateFixed,MapPin,Search,X} from "lucide-react";
import {useTranslations} from "next-intl";
import {countryName} from "@/config/listing-geography";
import {apiRequest} from "@/lib/api/client";
import {useSiteLocation,type Place} from "./site-location";
import {scopedLocationHref} from "./discovery-location";
import "flag-icons/css/flag-icons.min.css";
import css from "./site-location-picker.module.css";
type Suggestion={kind:"city"|"state"|"locality";value:string;country:string;context:string};
export function SiteLocationPicker({locale}:{locale:string}){
 const {place,status,locationMessage,locate,selectPlace,countryOptions}=useSiteLocation(),t=useTranslations("Site"),router=useRouter(),pathname=usePathname();
 const ref=useRef<HTMLDetailsElement>(null),[opened,setOpened]=useState(false),[country,setCountry]=useState("IN"),[term,setTerm]=useState(""),[selected,setSelected]=useState<Suggestion|null>(null),[options,setOptions]=useState<Suggestion[]>([]);
 const label=[place?.city||place?.county||place?.state,countryName(place?.countryCode,countryOptions)||place?.country].filter(Boolean).join(", ")||(status==="loading"?t("findingLocation"):t("chooseLocation"));
 const close=()=>{if(ref.current)ref.current.open=false;};
 useEffect(()=>{if(opened){setCountry(place?.countryCode||"IN");setTerm(place?.city||place?.county||"");setSelected(null);}},[opened,place?.city,place?.county,place?.countryCode]);
 useEffect(()=>{if(!opened)return;const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!ref.current?.contains(event.target))close();},escape=(event:KeyboardEvent)=>{if(event.key==="Escape")close();};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[opened]);
 useEffect(()=>{setOptions([]);if(!opened||selected||term.trim().length<2)return;const abort=new AbortController(),timer=setTimeout(()=>{void apiRequest<Suggestion[]>("/public/properties/suggestions?"+new URLSearchParams({q:term.trim(),country}),{signal:abort.signal}).then(rows=>setOptions(rows.filter(row=>["city","state","locality"].includes(row.kind)))).catch(()=>{});},180);return()=>{clearTimeout(timer);abort.abort();};},[opened,term,country,selected]);
 function browse(event:FormEvent){
  event.preventDefault();if(!term.trim())return;
  const chosen=selected??options.find(option=>option.value.toLowerCase()===term.trim().toLowerCase()),city=chosen?.value||term.trim();
  const same=place?.city?.toLowerCase()===city.toLowerCase()&&place.countryCode===country;
  const next:Place={...(same?place:{}),city,area:chosen?.kind==="locality"?chosen.value:"",state:chosen?.kind==="state"?chosen.value:chosen?.context||"",countryCode:chosen?.country||country,country:countryName(chosen?.country||country,countryOptions),source:"MANUAL",updatedAt:Date.now()};
  if(chosen?.kind==="locality")next.city=chosen.context||city;
  selectPlace(next);close();
  const kind=unlocalizedPath(pathname).split("/")[1];if(["properties","dealers","builders","professionals","workers","jobs","materials","projects"].includes(kind))router.push(scopedLocationHref(`${localePrefix(locale)}/${kind}`,next));
 }
 return <details ref={ref} className="market-popover market-location-menu" name="marketplace-header-menus" onToggle={event=>setOpened(event.currentTarget.open)}>
  <summary className="market-location" aria-label={`${t("chooseLocation")} · ${label}`} title={label} data-location-status={status}><MapPin size={16}/><span aria-live="polite">{label}</span><ChevronDown size={13}/></summary>
  {opened&&<div className={`market-popover-menu ${css.panel}`} data-motion="popover"><header><strong>{t("chooseLocation")}</strong><button type="button" aria-label={t("close")} onClick={close}><X size={19}/></button></header>
   <form onSubmit={browse}><div className={css.field}><span className={css.country}><span className={`fi fi-${country.toLowerCase()}`} aria-hidden="true"/><ChevronDown size={12}/><select aria-label="Country" value={country} onChange={event=>{setCountry(event.target.value);setTerm("");setSelected(null);}}>{countryOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></span><input type="search" name="location" aria-label="City or locality" placeholder="Search city or locality" autoComplete="off" maxLength={120} value={term} onChange={event=>{setTerm(event.target.value);setSelected(null);}}/><button type="submit" aria-label="Use selected location"><Search size={18}/></button></div>
   {options.length>0&&!selected&&<ul className={css.options} aria-label="Location suggestions">{options.map(option=><li key={option.country+option.context+option.value}><button type="button" onClick={()=>{setSelected(option);setTerm(option.value);}}><strong>{option.value}</strong><small>{[option.context,countryName(option.country,countryOptions)].filter(Boolean).join(", ")}</small></button></li>)}</ul>}
   </form><button type="button" className={css.locate} disabled={status==="loading"} onClick={locate}><LocateFixed size={17}/>{status==="loading"?t("findingLocation"):t("useLocation")}</button>
   {locationMessage&&status!=="ready"&&<p role="status">{locationMessage}</p>}
  </div>}
 </details>;
}
