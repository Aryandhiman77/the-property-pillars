"use client";

import {localePrefix, unlocalizedPath, normalizeLocationSearchParams, parseLocationSearch} from "@the-property-pillar/contracts";
import Link from "next/link";
import {MarketplaceShortcuts} from "./quick-explore";
import {SearchPreview} from "./search-preview";
import {MobileBudgetRange} from "./mobile-budget-range";
import {useLocationCurrency} from "@/components/ui/location-currency";
import {PriceAmountInput} from "@/components/ui/price-amount-input";
import {useMobileSearchLink} from "./mobile-search-link";
import {MaterialInput, MaterialSelect} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";

import {ArrowRight, ChevronDown, LocateFixed, Mic, Search, SlidersHorizontal} from "lucide-react";
import {constructionStatuses, propertyTypeKey,propertyBrowsingGroups,propertyBrowseShortcuts,residentialSearch,propertyFieldApplies,propertyComparisonContext,propertyPaymentFrequencies,propertySearchData} from "@the-property-pillar/contracts";
import {useSiteLocation} from "@/features/location/site-location";
import {countryName} from "@/config/listing-geography";
import {apiRequest} from "@/lib/api/client";
import {useTranslations} from "next-intl";
import {usePathname, useRouter, useSearchParams} from "next/navigation";
import {Suspense, useCallback, useEffect,useMemo, useId, useRef, useState, type FormEvent, type KeyboardEvent} from "react";
import type {ReactNode} from "react";
import {useCatalogue} from "@/features/marketplace/use-catalogue";
import {catalogueMatches} from "@the-property-pillar/contracts";
import {directoryFilterOptions,displayOption, marketplaceSearchScopes, type MarketplaceSearchScope} from "./search-scopes";
import styles from "./market-search.module.css";

type Segment = string;
type Suggestion = {kind: "state" | "city" | "locality" | "project" | "listing"; value: string; country: string; context: string; id: string | null};
type Recognition = {
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
};

const scopeOrder = ["properties", "materials", "professionals", "dealers", "builders", "jobs", "workers", "projects"] as const satisfies readonly MarketplaceSearchScope[];
type SearchTab = typeof scopeOrder[number];

type SearchProps = {locale: string; children?: ReactNode; compact?: boolean; advanced?: boolean;simple?:boolean};
export function MarketSearch(props: SearchProps) {
  return <Suspense><SearchForm {...props} /></Suspense>;
}

function SearchForm({locale, children, compact = false, advanced = false,simple=false}: SearchProps) {
  const routeQuery = useSearchParams().toString();
  const pathname = usePathname();
  const t = useTranslations("Site");
  const {countryOptions, place, status, locate} = useSiteLocation();
  const router = useRouter();
  const mobileLink = useMobileSearchLink(locale);
  const listId = useId();
  const panelId = useId();
  const filtersId = useId();
  const input = useRef<HTMLInputElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const searchForm = useRef<HTMLFormElement>(null);
  const budgetPanel = useRef<HTMLDetailsElement>(null);
  const voice = useRef<Recognition | null>(null);
  const restoredSearch=useRef<string|null>(null);
  const [intent, setIntent] = useState(advanced ? "" : "SALE");
  const [scope, setScope] = useState<SearchTab>(()=>scopeOrder.find(key=>marketplaceSearchScopes[key].route===unlocalizedPath(pathname).split("/")[1])??"properties");
  const [filterPopover, setFiltersOpen] = useState(false);
  const filtersOpen = filterPopover;
  const [places, setPlaces] = useState<Suggestion[]>([]);
  const [directoryFilters, setDirectoryFilters] = useState<Record<string, string>>({});
  const [facets, setFacets] = useState<Record<string, string[]>>({});
  const [segment, setSegment] = useState<Segment>(advanced ? "ALL" : "RESIDENTIAL");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [typeOpen, setTypeOpen] = useState(false);
  const [country, setCountry] = useState("");
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState<Suggestion | null>(null);
  const [suggestions, setSuggestions] = useState<{term: string; country: string; directory: string; items: Suggestion[]} | null>(null);
  const [suggestionFailure, setSuggestionFailure] = useState("");
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [locationRequested, setLocationRequested] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  const [construction, setConstruction] = useState("");
  const [postedBy, setPostedBy] = useState("");
  const [featured, setFeatured] = useState(false);
  const [budgetError, setBudgetError] = useState(false);
  const [previewCount,setPreviewCount]=useState<{query:string;route:string;total:number|null}>();
  const updatePreviewCount=useCallback((value:{query:string;route:string;total:number|null})=>setPreviewCount(value),[]);

  const q = term.trim();
  const currentScope = marketplaceSearchScopes[scope];
  const propertySearch = scope === "properties";
  const searchLabel = t(currentScope.placeholder);
  const hasBudget = propertySearch || scope === "workers";
  const matches = suggestions?.term === q && suggestions.country === country && suggestions.directory === currentScope.route ? suggestions.items.filter(item=>!advanced || item.kind!=="listing") : [];
  const typing = !selected && q.length > 0;
  const expanded = typing && focused && matches.length > 0;
  const propertyCatalogue=useCatalogue("properties",{country:country||place?.countryCode,purpose:intent||undefined});
  const scopeCatalogue=useCatalogue(scope,{country:country||place?.countryCode});
  const typeSelectionMode=useRef<"all"|"custom">("all");
  const typesForSegment=useMemo(()=>{
    const rows=propertyCatalogue.items??[],types=rows.filter(row=>row.kind==="PROPERTY_TYPE"&&row.code!=="FLAT");
    const map:Record<string,string[]>={ALL:types.map(row=>row.code)};
    for(const group of propertyBrowsingGroups(rows))map[group.code]=group.types.map(row=>row.code);
    for(const [root,codes] of Object.entries(propertyBrowseShortcuts))if(map[root])map[root]=[...new Set([...map[root]!,...codes.filter(code=>types.some(row=>row.code===code))])];
    return map;
  },[propertyCatalogue.items]);
  const typeChoices=useRef(typesForSegment);typeChoices.current=typesForSegment;
  const availableTypes = typesForSegment[segment]??[];
  const showBedroomFilter=residentialSearch({browseGroup:segment==="ALL"?undefined:segment,types:selectedTypes.join(",")});
  const propertyFilterData=propertySearchData({browseGroup:segment==="ALL"?undefined:segment,types:selectedTypes.join(",")});
  const [paymentFrequency,setPaymentFrequency]=useState("Monthly"),[priceBasis,setPriceBasis]=useState("PROPERTY");
  useEffect(()=>{
    if(!propertyCatalogue.items)return;
    setSelectedTypes(previous=>typeSelectionMode.current==="all"?typesForSegment[segment]??[]:previous.map(value=>propertyCatalogue.items?.find(row=>row.kind==="PROPERTY_TYPE"&&catalogueMatches(row,value))?.code??value));
  },[typesForSegment,segment,propertyCatalogue.items]);
  const {country:currencyCountry,currency:currencyCode}=useLocationCurrency(country || places[0]?.country);
  const scopeFilters = directoryFilterOptions(scope, facets,scopeCatalogue.items,directoryFilters).filter(filter=>(!advanced || !propertySearch || ["parking","furnishing","rera"].includes(filter.key))&&(!propertySearch||propertyFieldApplies(filter.key,propertyFilterData)));
  const activeFilterCount = [hasBudget && (min || max), ...(propertySearch ? [bedrooms, construction, postedBy, featured, selectedTypes.length !== availableTypes.length] : []), scope!=="materials"&&scope!=="projects"&&country, ...Object.values(directoryFilters)].filter(Boolean).length;

  useEffect(()=>{
    if(!advanced || !window.visualViewport)return;
    const viewport=window.visualViewport,page=host.current?.closest<HTMLElement>("main");
    const resize=()=>page?.style.setProperty("--advanced-search-height",`${viewport.height}px`);
    resize();viewport.addEventListener("resize",resize);
    return()=>{viewport.removeEventListener("resize",resize);page?.style.removeProperty("--advanced-search-height");};
  },[advanced]);

  useEffect(() => {
    if (!compact && !advanced) return;
    let params = new URLSearchParams(routeQuery);
    let route = pathname;
    if (advanced && params.get("from")) {
      try {
        const source = new URL(params.get("from")!, "https://search.invalid");
        params = source.searchParams;
        route = source.pathname;
      } catch {}
    }
    const savedPlaces: Suggestion[] = params.getAll("place").flatMap(value => {
      try {
        const item = JSON.parse(value);
        return ["city", "state", "locality"].includes(item.kind) && typeof item.value === "string"
          ? [{...item, country: item.country ?? "", context: item.context ?? "", id: null}] : [];
      } catch {return [];}
    });
    const activeScope = scopeOrder.find(key => marketplaceSearchScopes[key].route === unlocalizedPath(route).split("/")[1]);
    const searchKey=JSON.stringify([route,...["q","place","city","locality","projectName","state"].map(key=>params.getAll(key))]);
    const changedSearch=restoredSearch.current!==searchKey;
    restoredSearch.current=searchKey;
    if (activeScope) setScope(activeScope);
    const savedSegment = params.get("browseGroup")||params.get("segment");
    setPaymentFrequency(params.get("priceFrequency")||"Monthly");setPriceBasis(params.get("priceBasis")||"PROPERTY");
    const nextSegment: Segment = savedSegment || "ALL";
    setSegment(nextSegment);
    typeSelectionMode.current=params.get("types")?"custom":"all";
    setSelectedTypes(params.get("types")?params.get("types")!.split(","):typeChoices.current[nextSegment]??[]);
    setMin(params.get("minPrice") || "");
    setMax(params.get("maxPrice") || "");
    setBedrooms(params.get("bedrooms") || "");
    setConstruction(params.get("construction") || "");
    setPostedBy(params.get("postedBy") || "");
    setFeatured(params.get("featured") === "1");
    if(changedSearch){
      setPlaces(savedPlaces);
      setTerm(params.get("q") || params.get("city") || params.get("locality") || params.get("projectName") || params.get("state") || savedPlaces[0]?.value || "");
      setSelected(null);setFocused(false);setFiltersOpen(false);
    }
    setCountry(params.get("country") || "");
    setIntent(params.get("intent") || (advanced ? "" : "SALE"));
  }, [routeQuery, compact, advanced, pathname]);


  useEffect(() => {
    if (advanced || !filtersOpen) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !searchForm.current?.contains(event.target)) setFiltersOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [advanced, filtersOpen]);

  useEffect(() => {
    if (!budgetError || !filtersOpen || !budgetPanel.current) return;
    budgetPanel.current.open = true;
    budgetPanel.current.querySelector("input")?.focus();
  }, [budgetError, filtersOpen]);

  useEffect(() => {
    setFacets({});
    if (!filtersOpen || scope === "properties" || scope === "projects" || scope === "builders") return;
    const abort = new AbortController();
    void apiRequest<Record<string, string[]>>(`/public/${currentScope.route}/facets`, {signal: abort.signal})
      .then((result) => {if (!abort.signal.aborted) setFacets(result);}, () => {});
    return () => abort.abort();
  }, [filtersOpen, scope, currentScope.route]);

  useEffect(() => {
    if (q.length < 2 || selected || !focused) return;
    const controller = new AbortController();
    const phrase=parseLocationSearch(q,scope);
    const params = new URLSearchParams({q:phrase?.locations.at(-1)||q});
    if (country) params.set("country", country);
    const timeout = window.setTimeout(() => {
      const request = apiRequest<Suggestion[]>(`/public/properties/suggestions?${params}&directory=${scope==="builders"?"properties":currentScope.route}`, {signal: controller.signal});
      void request.then((items) => {if (!controller.signal.aborted) {setSuggestionFailure(""); setSuggestions({term: q, country, directory: currentScope.route, items});}})
        .catch(() => {if (!controller.signal.aborted) {setSuggestions(null); setSuggestionFailure(q);}});
    }, 220);
    return () => {window.clearTimeout(timeout); controller.abort();};
  }, [q, selected, focused, country, currentScope.route, scope]);

  useEffect(() => {
    if (!locationRequested || status === "loading") return;
    if (place && status === "ready") {
      const value = place.city || place.area || place.state;
      if (value) {
        const nearby: Suggestion = {kind: place.city ? "city" : place.area ? "locality" : "state", value, country: place.countryCode ?? "",
          context: place.city ? place.state : "", id: null};
        chooseSuggestion(nearby);
      }
      setFeedback("");
    } else setFeedback(t("searchLocationUnavailable"));
    setLocationRequested(false);
  }, [locationRequested, place, status, t]);

  useEffect(() => () => {
    const recognition = voice.current;
    voice.current = null;
    recognition?.abort();
  }, []);

  function setSearchText(value: string) {
    setTerm(value.slice(0, 120));
    setPlaces([]);
    setSelected(null);
    setActive(-1);
    setFocused(true);
    setFiltersOpen(false);
  }

  function chooseSuggestion(suggestion: Suggestion) {
    setSelected(suggestion);setTerm(suggestion.value);
    setPlaces(["city","state","locality"].includes(suggestion.kind)?[suggestion]:[]);
    setActive(-1);
    setFocused(false);
    setFiltersOpen(false);
    void runSearch(suggestion);
  }

  function chooseSegment(value: Segment, open = false) {
    setSegment(value);
    typeSelectionMode.current="all";setSelectedTypes(typesForSegment[value]??[]);
    setTypeOpen(open);
  }

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (expanded) event.preventDefault();
      setFocused(false);
    }
    if (!expanded) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => event.key === "ArrowDown" ? (index + 1) % matches.length : index <= 0 ? matches.length - 1 : index - 1);
    } else if (event.key === "Enter" && active >= 0 && matches[active]) {
      event.preventDefault();
      chooseSuggestion(matches[active]);
    }
  }

  function toggleVoice() {
    if (voice.current) {
      const recognition = voice.current;
      voice.current = null;
      setVoiceActive(false);
      recognition.abort();
      return;
    }
    const browser = window as typeof window & {SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition};
    const Speech = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Speech) {setFeedback(t("searchVoiceUnavailable")); return;}
    const recognition = new Speech();
    voice.current = recognition;
    recognition.lang = locale === "en" && (country || place?.countryCode) ? `en-${country || place?.countryCode}` : locale;
    function finishListening() {
      if (voice.current !== recognition) return;
      voice.current = null;
      setVoiceActive(false);
    }
    function handleVoiceError() {
      if (voice.current !== recognition) return;
      finishListening();
      setFeedback(t("searchVoiceUnavailable"));
    }
    recognition.onstart = () => {
      if (voice.current === recognition) setVoiceActive(true);
    };
    recognition.onresult = (event) => {
      if (voice.current !== recognition) return;
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {input.current?.focus(); setSearchText(transcript); setFeedback("");}
    };
    recognition.onerror = handleVoiceError;
    recognition.onend = finishListening;
    setFeedback("");
    try {recognition.start();} catch {handleVoiceError();}
  }

  function searchParams() {
    const params = new URLSearchParams(currentScope.fixed);
    if (propertySearch && intent) params.set("intent", intent);
    if (propertySearch && segment !== "ALL") params.set("browseGroup", segment);
    if (propertySearch && selectedTypes.length && selectedTypes.length !== availableTypes.length) {
      params.set("types", selectedTypes.map(propertyTypeKey).join(","));
    }
    if (q&&(!places.length||!places.some(place=>place.value.toLowerCase()===q.toLowerCase()))) {
      if (propertySearch && selected?.kind === "project" && !selected.id) params.set("projectName", q);
      else params.set("q", q);
    }
    if (propertySearch && featured) params.set("featured", "1");
    if (country && scope !== "projects") params.set("country", country);
    if (hasBudget && (min || max)) params.set("currency", currencyCode);
    if(scope==="workers"&&(min||max||directoryFilters.rateBasis)){params.set("rateBasis",directoryFilters.rateBasis||"Daily");params.set("currency",currencyCode);}
    for (const {kind, value, country: code, context,id} of places) {
      params.append("place", JSON.stringify({kind, value,cityId:kind==="city"&&id?id:undefined,exact:true,country: code || undefined, context: context || undefined}));
    }
    const selectedFilters = {
      ...directoryFilters, ...(hasBudget ? {minPrice: min, maxPrice: max} : {}), ...(propertySearch ? {bedrooms:showBedroomFilter?bedrooms:"", construction:propertyFieldApplies("constructionStatus",propertyFilterData)?construction:"", postedBy} : {}),
    };
    for (const [key, value] of Object.entries(selectedFilters)) if (value) params.set(key, value);
    if(propertySearch){if(["RENT","LEASE"].includes(intent)){params.set("priceFrequency",paymentFrequency);params.set("priceBasis",priceBasis);}const context=propertyComparisonContext(Object.fromEntries(params));if(context)for(const [key,value]of Object.entries(context))params.set(key,value);else{params.delete("priceFrequency");params.delete("priceBasis");}}
    return normalizeLocationSearchParams(params,scope).toString();
  }
  const queryString = searchParams();

  async function runSearch(picked:Suggestion|null=selected) {
    if (picked?.id && (picked.kind === "project" || picked.kind === "listing")) {
      router.push(`${localePrefix(locale)}/${picked.kind === "project" ? "projects" : currentScope.route}/${encodeURIComponent(picked.id)}`);
      return;
    }
    if (hasBudget && ([min, max].some((value) => value && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1e15)) ||
      (min && max && Number(min) > Number(max)))) {
      setBudgetError(true);
      setFiltersOpen(true);
      return;
    }
    const params=new URLSearchParams(queryString),phrase=parseLocationSearch(q,scope);
    if(picked){
      for(const key of ["q","place","city","locality","state","projectName"])params.delete(key);
      if(["city","state","locality"].includes(picked.kind)){
        if(phrase?.keyword)params.set("q",phrase.keyword);
        params.set("place",JSON.stringify({kind:picked.kind,value:picked.value,cityId:picked.kind==="city"?picked.id||undefined:undefined,exact:true,country:picked.country||undefined,context:picked.context||undefined}));
      }else params.set(propertySearch&&picked.kind==="project"?"projectName":"q",picked.value);
    }else if(q&&!phrase){
      const normal=(value:string)=>value.trim().toLocaleLowerCase();
      let known=matches.find(item=>["city","state","locality"].includes(item.kind)&&normal(item.value)===normal(q));
      if(!known){
        try{
          const lookup=new URLSearchParams({q,...(country?{country}:{})});
          const rows=await apiRequest<Suggestion[]>(`/public/properties/suggestions?${lookup}`);
          const exact=rows.filter(item=>["city","state","locality"].includes(item.kind)&&normal(item.value)===normal(q));
          known=exact.find(item=>item.country===place?.countryCode)??exact[0];
        }catch{/* A failed suggestion lookup must not prevent a keyword search. */}
      }
      if(known){params.delete("q");params.delete("place");params.set("place",JSON.stringify({kind:known.kind,value:known.value,country:known.country||undefined,context:known.context||undefined}));}
    }
    router.push(`${localePrefix(locale)}/${currentScope.route}?${params}`);
  }
  function onSubmit(event:FormEvent<HTMLFormElement>){event.preventDefault();void runSearch();}

  const segmentLabel:Record<string,string>={ALL:t("allSearchTypes"),...Object.fromEntries(propertyBrowsingGroups(propertyCatalogue.items??[]).map(group=>[group.code,group.label]))};
  const kindLabels = {state: t("searchState"), city: t("searchCity"), locality: t("searchLocality"), project: t("searchProject"), listing: t("listingTitle")};
  const scopeLabels: Record<SearchTab, string> = {
    properties: t("properties"), materials: t("materials"), professionals: t("professionals"), dealers: t("dealers"),
    jobs: t("jobs"), workers: t("workers"), projects: t("projects"), builders: t("propertyPosterBuilder"),
  };
  const headerSearch = compact;

  function changeScope(key:SearchTab) {
    if(key!==scope){
      setPlaces([]); setCountry(""); setLocationRequested(false); setSuggestionFailure(""); setTerm(""); setScope(key); setDirectoryFilters({}); setTypeOpen(false);
      setMin(""); setMax(""); setBudgetError(false); setSelected(null); setActive(-1);
    }
    setFiltersOpen(!advanced);
  }
  function clearFilters(){
    setIntent("");chooseSegment("ALL");setMin("");setMax("");setBedrooms("");setConstruction("");setPostedBy("");setFeatured(false);setCountry("");setDirectoryFilters({});setBudgetError(false);
  }
  const hasSearch=q.length>=2 || places.length>0;
  const total=hasSearch&&previewCount?.query===queryString&&previewCount.route===currentScope.route?previewCount.total:null;

  const advancedScope=scope;
  const scopeBar = advanced ? <MarketplaceShortcuts locale={locale} selection={advancedScope} onSelect={path=>{
    if(path==="finance-services"){router.push(`${localePrefix(locale)}/finance-services`);return;}
    changeScope(path as SearchTab);setPostedBy("");setFiltersOpen(false);setFocused(false);
  }}/> : <div className={styles.scopeBar} role="group" aria-label="Search categories">
    {scopeOrder.map((key) => <MuiButton type="button" key={key} aria-pressed={scope === key} onClick={() => {
      changeScope(key);
    }}>{scopeLabels[key]}</MuiButton>)}
  </div>;

  const locationTool = scope !== "materials" && <MuiButton className={styles.iconButton} type="button" title={t("useLocation")} aria-label={t("useLocation")} disabled={locationRequested}
    onClick={() => {if(!advanced)setFiltersOpen(true); setLocationRequested(true); if (!place) locate();}}><LocateFixed size={19} aria-hidden="true" /></MuiButton>;

  const filtersAllowed=!advanced||(propertySearch&&postedBy!=="BUILDER");
  const filterPanel = (filtersOpen&&filtersAllowed) || (typing && focused) ? <div className={styles.filtersPanel} id={filtersId} role="group" aria-label="Search filters">
      {expanded && <ul role="listbox" id={listId} className={styles.suggestions} aria-label={t("searchSuggestions")}>
        {matches.map((suggestion, index) => <li key={`${suggestion.kind}:${suggestion.country}:${suggestion.value}:${suggestion.context}:${suggestion.id ?? ""}`}
          role="option" id={`${listId}-${index}`} aria-selected={active === index}
          onPointerDown={(event) => event.preventDefault()} onClick={() => chooseSuggestion(suggestion)}>
          <span>{suggestion.value}{(suggestion.context || suggestion.country) && <small>{[suggestion.context, countryName(suggestion.country, countryOptions)].filter(Boolean).join(", ")}</small>}</span>
          <span>{kindLabels[suggestion.kind]}</span>
        </li>)}
      </ul>}
      {!expanded && focused && !selected && q.length >= 2 && (suggestionFailure === q || (suggestions?.term === q &&
        suggestions.country === country && suggestions.directory === currentScope.route && !matches.length)) &&
        <p className={styles.suggestionMessage} role="status">{suggestionFailure === q ? "Suggestions are temporarily unavailable. You can still search." : "No suggestions found. Press Search to see matching results."}</p>}
      {filtersOpen && filtersAllowed && <>
      {advanced && <div className={styles.drawerHeading}><strong>Refine search</strong><MuiButton type="button" onClick={clearFilters}>{t("clearFilters")}</MuiButton></div>}
      {headerSearch && !advanced && <div className={styles.panelMenu}>{scopeBar}<div className={styles.panelTools}>{locationTool}</div></div>}
      {propertySearch && <div className={styles.intent} role="group" aria-label={t("listingType")}>
        {advanced && <MuiButton type="button" aria-pressed={!intent} onClick={() => setIntent("")}>{t("allIntents")}</MuiButton>}
        <MuiButton type="button" aria-pressed={intent === "SALE"} onClick={() => setIntent("SALE")}>{t("buy")}</MuiButton>
        <MuiButton type="button" aria-pressed={intent === "RENT"} onClick={() => setIntent("RENT")}>{t("rent")}</MuiButton>
        {headerSearch && <MuiButton type="button" aria-expanded={typeOpen} aria-controls={panelId} onClick={() => setTypeOpen(!typeOpen)}>
          {segmentLabel[segment]??displayOption(segment)} <ChevronDown size={15} aria-hidden="true" />
        </MuiButton>}
      </div>}
      {typeOpen && propertySearch && <div className={styles.typePanel} id={panelId}>
        <div className={styles.panelHead}>
          <div role="group" aria-label={t("propertyTypes")}>
            {(Object.keys(segmentLabel) as Segment[]).filter(key => advanced || key !== "ALL").map((key) => <MuiButton type="button" key={key} aria-pressed={segment === key} onClick={() => chooseSegment(key, true)}>{segmentLabel[key]}</MuiButton>)}
          </div>
          <MuiButton type="button" onClick={() => setSelectedTypes([])}>{t("clearFilters")}</MuiButton>
        </div>
        <div className={styles.typeGrid}>
          {availableTypes.map((label) => <label key={label}><MaterialInput type="checkbox" checked={selectedTypes.includes(label)}
            onChange={(event) => {typeSelectionMode.current="custom";setSelectedTypes(event.target.checked ? [...selectedTypes, label] : selectedTypes.filter((type) => type !== label));}} />{propertyCatalogue.items?.find(row=>row.kind==="PROPERTY_TYPE"&&row.code===label)?.label??displayOption(label)}</label>)}
        </div>
      </div>}
      <div className={styles.filters}>
        {advanced && propertySearch && <label className={`${styles.filterSelect} ${styles.mobilePropertyTypes}`} data-active={segment!=="ALL"}>
          <MaterialSelect aria-label="Property type" value={segment} onChange={event=>chooseSegment(event.target.value as Segment, false)}>
            {(Object.keys(segmentLabel) as Segment[]).map(key=><option key={key} value={key}>{segmentLabel[key]}</option>)}
          </MaterialSelect>
        </label>}
        {advanced && propertySearch && <MuiButton className={styles.typeChip} data-active={segment!=="ALL"} type="button" aria-expanded={typeOpen} aria-controls={panelId} onClick={()=>setTypeOpen(!typeOpen)}>Property type <ChevronDown size={13}/></MuiButton>}
        {hasBudget && <details name={panelId} ref={budgetPanel} className={styles.budget}>
          <summary data-active={Boolean(min || max)}>{scope==="workers"?"Service rate":t("searchBudget")} <ChevronDown size={15} aria-hidden="true" /></summary>
          <div className={styles.budgetPanel}>
            {scope==="workers"?<><label>Minimum service rate ({currencyCode})<MaterialInput aria-label="Minimum service rate" type="number" min={0} value={min} aria-invalid={budgetError} onChange={event=>{setMin(event.target.value);setBudgetError(false);}}/></label><label>Maximum service rate ({currencyCode})<MaterialInput aria-label="Maximum service rate" type="number" min={0} value={max} aria-invalid={budgetError} onChange={event=>{setMax(event.target.value);setBudgetError(false);}}/></label></>:<><label>{t("searchMinBudget")}<PriceAmountInput label="Minimum budget" value={min} currency={currencyCode} aria-invalid={budgetError} onChange={value=>{setMin(value);setBudgetError(false);}}/></label><label>{t("searchMaxBudget")}<PriceAmountInput label="Maximum budget" value={max} currency={currencyCode} aria-invalid={budgetError} onChange={value=>{setMax(value);setBudgetError(false);}}/></label></>}
            {budgetError && <p className={styles.budgetError} id={`${panelId}-budget`} role="alert">{t("searchBudgetError")}</p>}
          </div>
        </details>}
        {propertySearch && <>{showBedroomFilter&&<label className={styles.filterSelect} data-filter="bedrooms" data-active={Boolean(bedrooms)}><MaterialSelect aria-label={t("searchBedrooms")} value={bedrooms} onChange={(event) => setBedrooms(event.target.value)}>
          <option value="">{t("searchBedrooms")}</option>{["0", "1", "2", "3", "4", "5+"].map((value) => <option key={value} value={value}>{value} · {t("searchBedrooms")}</option>)}
        </MaterialSelect></label>}
        {propertyFieldApplies("constructionStatus",propertyFilterData)&&<label className={styles.filterSelect} data-filter="construction" data-active={Boolean(construction)}><MaterialSelect aria-label={t("searchConstruction")} value={construction} onChange={(event) => setConstruction(event.target.value)}>
          <option value="">{t("searchConstruction")}</option>{constructionStatuses.map((value, index) => <option key={value} value={value}>{t((["searchReady", "searchUnderConstruction", "searchNewLaunch"] as const)[index])}</option>)}
        </MaterialSelect></label>}
        {["RENT","LEASE"].includes(intent)&&<><label>Budget payment frequency<MaterialSelect aria-label="Budget payment frequency" value={paymentFrequency} onChange={e=>setPaymentFrequency(e.target.value)}>{propertyPaymentFrequencies.map(value=><option key={value}>{value}</option>)}</MaterialSelect></label><label>Budget price basis<MaterialSelect aria-label="Budget price basis" value={priceBasis} onChange={e=>setPriceBasis(e.target.value)}><option value="PROPERTY">Entire property</option><option value="BED">Per bed</option><option value="ROOM">Per room</option></MaterialSelect></label></>}
        <label className={styles.filterSelect} data-filter="postedBy" data-active={Boolean(postedBy)}><MaterialSelect aria-label={t("listedBy")} value={postedBy} onChange={(event) => setPostedBy(event.target.value)}>
          <option value="">{t("listedBy")}</option><option value="OWNER">{t("propertyPosterOwner")}</option><option value="DEALER">{t("propertyPosterDealer")}</option><option value="BUILDER">{t("propertyPosterBuilder")}</option>
        </MaterialSelect></label>
        <label className={styles.filterCheck} data-active={featured}><MaterialInput type="checkbox" checked={featured} onChange={(event) => setFeatured(event.target.checked)} />{advanced?"Featured":t("featuredProperties")}</label></>}
        {scopeFilters.map(({key, label, options}) => <label className={styles.filterSelect} key={key} data-filter={key} data-active={Boolean(directoryFilters[key])}>
          <MaterialSelect aria-label={label} value={directoryFilters[key] ?? ""} onChange={(event) => setDirectoryFilters((current) => ({...current, ...(key==="professionalGroup"?{serviceType:""}:key==="tradeGroup"?{trade:""}:{}),[key]: event.target.value}))}>
            <option value="">{label}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </MaterialSelect></label>)}
        {scope !== "materials" && scope !== "projects" && <label className={`${styles.filterSelect} ${styles.country} ${advanced?styles.advancedCountry:""}`} data-active={Boolean(selected?.country || country)}><MaterialSelect aria-label={t("country")} value={selected?.country || country} onChange={(event) => {setCountry(event.target.value); setSelected(null); setActive(-1);}}>
          <option value="">{t("allCountries")}</option>{countryOptions.filter(item => scope !== "dealers" || facets.country?.includes(item.value)).map(({value, label}) => <option key={value} value={value}>{label}</option>)}
        </MaterialSelect></label>}
        {!advanced && <MuiButton type="button" onClick={() => {setFiltersOpen(false); setTypeOpen(false);}}>Close filters</MuiButton>}
      </div>
      {advanced && hasBudget && <MobileBudgetRange min={min} max={max} currency={currencyCode} countryCode={currencyCountry} intent={intent} propertySearch={propertySearch} locale={locale}
        error={budgetError?t("searchBudgetError"):undefined}
        onChange={(lower,upper)=>{setMin(lower);setMax(upper);setBudgetError(false);}}/>}
      </>}
  </div> : null;

  const form = <form action={`${localePrefix(locale)}/${currentScope.route}`} method="get" data-typing={(typing && !filtersOpen) || undefined} className={headerSearch ? styles.headerSearch : styles.search} ref={searchForm} noValidate onSubmit={onSubmit} aria-label={t("search")}
    onBlur={(event) => {if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setFiltersOpen(false);}}
    onKeyDown={(event) => {if (event.key === "Escape" && !event.defaultPrevented && (filtersOpen || focused)) {
      event.preventDefault();
      input.current?.focus();
      setFiltersOpen(false);
      setFocused(false);
    }}}>
    {[...new URLSearchParams(queryString)].filter(([key])=>!["q","place","city","locality","state","projectName"].includes(key)).map(([key,value],index)=><input key={key+index} type="hidden" name={key} value={value}/>)}
    {!headerSearch && !advanced && scopeBar}
    <div className={styles.searchRow}>
      {advanced&&filtersAllowed&&<MuiButton className={styles.advancedFilterButton} type="button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={()=>{setFocused(false);setFiltersOpen(!filtersOpen);}}><SlidersHorizontal size={16}/>Filters</MuiButton>}
      {!advanced && !headerSearch && propertySearch && <MuiButton className={styles.category} type="button" aria-expanded={filtersOpen && typeOpen} aria-controls={panelId}
        onClick={() => {setFiltersOpen(true); setTypeOpen(!filtersOpen || !typeOpen);}}>
        {segmentLabel[segment]} <ChevronDown size={17} aria-hidden="true" />
      </MuiButton>}
      <div className={styles.searchField}>
        <Search size={18} aria-hidden="true" />
        <div className={styles.searchEntry}>
          <MaterialInput ref={input} name="q" type="search" value={term} aria-label={searchLabel}
            placeholder={searchLabel}
            maxLength={120} autoComplete="off" role="combobox"
            aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? listId : undefined} aria-details={filtersOpen ? filtersId : undefined}
            aria-activedescendant={expanded && active >= 0 ? `${listId}-${active}` : undefined}
            onFocus={() => setFocused(true)}
            onClick={() => setFocused(true)}
            onBlur={() => setFocused(false)} onKeyDown={onSearchKey} onChange={(event) => setSearchText(event.target.value)} />
        </div>
      </div>
      <div className={styles.controls}>
        {!simple&&<MuiButton className={styles.filterToggle} data-active={activeFilterCount > 0} type="button" aria-expanded={filtersOpen} aria-controls={filtersId} onClick={() => {setFocused(false); setFiltersOpen(!filtersOpen);}}>Filters{activeFilterCount > 0 && ` (${activeFilterCount})`}</MuiButton>}
        {!headerSearch && locationTool}
        {!simple&&<MuiButton className={`${styles.iconButton} ${styles.voiceButton}`} type="button" title={t("searchVoice")} aria-label={t("searchVoice")}
          aria-pressed={voiceActive} onClick={toggleVoice}><Mic size={19} aria-hidden="true" /></MuiButton>}
        <MuiButton variant="contained" className={`market-button ${styles.submit}`} type="submit" aria-label={t("search")}>{advanced ? <><Search className={styles.mobileSearchIcon} size={18} aria-hidden="true"/><span className={styles.searchText}>{t("search")}</span></> : headerSearch ? <ArrowRight size={17} aria-hidden="true" /> : t("search")}</MuiButton>
      </div>
    </div>
    {advanced && scopeBar}
    {!headerSearch && scope !== "materials" && children}
    {filterPanel}
    {advanced && hasSearch && <SearchPreview locale={locale} route={currentScope.route} query={queryString} onCount={updatePreviewCount} countOnly/>}
    {advanced && <div className={styles.resultsBar}><MuiButton type="submit" variant="contained" className={styles.viewResults}>{total!==null&&total!==undefined?(locale==="en"?`View all ${total} results`:`${t("viewResults")} (${total})`):t("viewResults")}</MuiButton></div>}
    {feedback && <p className={styles.feedback} role="status">{feedback}</p>}
  </form>;
  return <div className={simple?styles.directorySearch:advanced ? styles.advanced : styles.inlineSearch} ref={host} data-home-search={!advanced&&!compact||undefined}>
    {!advanced&&!simple && <Link className={styles.mobileTrigger} {...mobileLink}><Search size={18} aria-hidden="true"/>{term || places.map(item => item.value).join(", ") || (compact ? "Search marketplace" : searchLabel)}</Link>}
    {form}
  </div>;
}
