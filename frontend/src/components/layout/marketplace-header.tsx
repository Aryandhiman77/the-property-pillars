"use client";

import {localePrefix, unlocalizedPath} from "@the-property-pillar/contracts";
import {useMarketplaceNavigation} from "@/features/marketplace/navigation-loading";
import AppBar from "@mui/material/AppBar";
import {FreeBadge} from "@/components/ui/free-badge";
import Link from "next/link";
import {Plus, Search, X, SlidersHorizontal} from "lucide-react";
import {useTranslations} from "next-intl";
import {usePathname, useRouter} from "next/navigation";
import {useEffect, useRef, useState} from "react";
import {usePostingAction} from "./posting-action";
import {MarketplaceAccountLink} from "@/features/auth/marketplace-session";
import {SiteLocationLabel} from "@/features/location/site-location";
import {MarketplaceShortcuts} from "@/features/home/quick-explore";
import {useMobileSearchLink} from "@/features/home/mobile-search-link";
import {SectionNavigation} from "./section-navigation";
import {BrandLogo} from "./brand-logo";
import {MarketplaceNavigation} from "./marketplace-navigation";
import {LocaleMenu} from "./locale-menu";
import {ManualUatLink} from "./manual-uat-link";
import {MarketSearch} from "@/features/home/market-search";
import {marketplaceSearchScopes} from "@/features/home/search-scopes";
import {ArticleHeader} from "@/features/articles/article-header";
import type {AppLocale} from "@/i18n/config";

const sectionLinks = [
  ["properties?intent=SALE", "homesForSale"],
  ["properties?intent=RENT", "homesForRent"],
  ["dealers", "dealers"],
  ["professionals", "professionals"],
  ["workers", "workers"],
  ["materials", "buildingMaterials"],
  ["finance-services", "loanHeroLabel"],
  ["projects", "projects"],
] as const;

export function MarketplaceHeader({locale}: {locale: AppLocale}) {
  const t = useTranslations("Site");
  const posting = usePostingAction(locale);
  const prefix = localePrefix(locale);
  const pathname = usePathname();
  const router=useRouter();
  const navigationState=useMarketplaceNavigation();
  const displayPath=navigationState.pending?new URL(navigationState.pending.href,"https://marketplace.invalid").pathname:pathname;
  const listingPage = /^\/(properties|materials|dealers|builders|professionals|workers|jobs|projects)\/?$/.test(unlocalizedPath(displayPath));
  const categoryPage = listingPage || unlocalizedPath(displayPath) === "/finance-services";
  const searchScope = Object.values(marketplaceSearchScopes).find(scope => scope.route === unlocalizedPath(displayPath).split("/")[1]);
  const searchPlaceholder = searchScope && "placeholder" in searchScope ? t(searchScope.placeholder) : t("searchPlaces");
  const home = !navigationState.pending && (pathname === prefix || pathname === prefix + "/");
  const mobileSearch=useMobileSearchLink(locale);
  const [homeSearchScrolled,setHomeSearchScrolled]=useState(false);
  useEffect(()=>{
    if(!home){setHomeSearchScrolled(false);return;}
    const header=document.querySelector<HTMLElement>(".market-header-home");
    let frame=0;
    const update=()=>{frame=0;const anchor=document.querySelector<HTMLElement>("[data-home-search]");if(!anchor||!header)return;mutation.disconnect();setHomeSearchScrolled(matchMedia("(max-width:900px)").matches&&anchor.getBoundingClientRect().bottom<=header.getBoundingClientRect().height);};
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const mutation=new MutationObserver(schedule);mutation.observe(document.body,{childList:true,subtree:true});
    const resize=new ResizeObserver(schedule);if(header)resize.observe(header);update();
    window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule);
    return()=>{cancelAnimationFrame(frame);mutation.disconnect();resize.disconnect();window.removeEventListener("scroll",schedule);window.removeEventListener("resize",schedule);};
  },[home]);
  const [shiftedFilters,setShiftedFilters]=useState<{shifted:boolean;count:number}>({shifted:false,count:0});
  useEffect(()=>{const listener=(event:Event)=>setShiftedFilters((event as CustomEvent).detail);window.addEventListener("tpp:listing-filters-position",listener);return()=>window.removeEventListener("tpp:listing-filters-position",listener);},[]);
  const [listingTerm,setListingTerm]=useState("");
  useEffect(()=>{const sync=(event:Event)=>setListingTerm((event as CustomEvent<string>).detail);window.addEventListener("tpp:listing-search-state",sync);return()=>window.removeEventListener("tpp:listing-search-state",sync);},[]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchFocused,setSearchFocused]=useState(false);
  const [scrollingUp,setScrollingUp]=useState(false);
  const [pastTop,setPastTop]=useState(false);
  useEffect(()=>{
    setScrollingUp(false);setSearchFocused(false);setPastTop(window.scrollY>80);
    const header=document.querySelector<HTMLElement>('.market-header');
    let baseline=header?.offsetHeight??0,previous=window.scrollY,frame=0;
    // Scroll anchoring adjusts scrollY when our header collapses. Remove that height change
    // from the measurement so it cannot reverse direction and reopen the same header.
    const update=()=>{frame=0;const raw=Math.max(0,window.scrollY),current=Math.max(0,raw-((header?.offsetHeight??baseline)-baseline)),delta=current-previous;setPastTop(value=>raw<10?false:value?current>65:current>95);if(Math.abs(delta)<8)return;previous=current;if(raw<10)setScrollingUp(false);else setScrollingUp(delta<0);};
    const resize=()=>{baseline=header?.offsetHeight??0;previous=window.scrollY;};
    const scroll=()=>{if(!frame)frame=requestAnimationFrame(update);};
    window.addEventListener("scroll",scroll,{passive:true});
    window.addEventListener("resize",resize);
    return()=>{cancelAnimationFrame(frame);window.removeEventListener("scroll",scroll);window.removeEventListener("resize",resize);};
  },[pathname]);
  const searchSlot = useRef<HTMLDivElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {setSearchOpen(false);}, [pathname]);
  useEffect(() => {
    if (searchOpen) searchSlot.current?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
  }, [searchOpen]);
  function closeSearch() {
    setSearchOpen(false);
    requestAnimationFrame(() => searchButton.current?.focus());
  }
  const navigation = (
      <div className={"market-width market-nav" + (home ? "" : " market-nav--with-search")} data-search-open={searchOpen || undefined}>
        <div className="market-brand-location">
          <Link className="market-brand" href={prefix||"/"}><BrandLogo /></Link>
          <SiteLocationLabel locale={locale} />
        </div>
        <div id="market-header-search" className="market-header-search" ref={searchSlot} onFocusCapture={()=>setSearchFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setSearchFocused(false);}}
          onKeyDown={event => {if (event.key === "Escape" && !event.defaultPrevented && searchOpen) closeSearch();}}>
          {!home && <><div className="market-desktop-header-search"><MarketSearch locale={locale} compact /></div>
            {listingPage&&<form className="market-mobile-listing-search" onSubmit={event=>{event.preventDefault();if(unlocalizedPath(pathname)==="/projects"){const url=new URL(window.location.href);if(listingTerm.trim())url.searchParams.set("q",listingTerm.trim());else url.searchParams.delete("q");url.searchParams.delete("page");router.push(url.pathname+url.search);}else window.dispatchEvent(new CustomEvent("tpp:listing-search",{detail:listingTerm}));}}><Search size={18}/><input aria-label="Search marketplace" placeholder={searchPlaceholder} value={listingTerm} maxLength={120} onChange={event=>{setListingTerm(event.target.value);window.dispatchEvent(new CustomEvent("tpp:listing-search",{detail:event.target.value}));}}/>{shiftedFilters.shifted?<button type="button" onClick={()=>window.dispatchEvent(new Event("tpp:open-listing-filters"))}><SlidersHorizontal size={17}/>Filters{shiftedFilters.count>0?` (${shiftedFilters.count})`:""}</button>:null}</form>}
            {shiftedFilters.shifted&&<button type="button" className="market-header-filters market-legacy-header-filters" onClick={()=>window.dispatchEvent(new Event("tpp:open-listing-filters"))}><SlidersHorizontal size={17}/>Filters{shiftedFilters.count>0?` (${shiftedFilters.count})`:""}</button>}
            {searchOpen && <button type="button" className="market-search-close" aria-label={t("close")} onClick={closeSearch}><X size={18}/></button>}</>}
        </div>
        <div className="market-nav-center">
          <MarketplaceNavigation locale={locale} compact={!home} />
          {!home && <button type="button" className="market-search-toggle" aria-controls="market-header-search" aria-label={t("search")}
            aria-expanded={searchOpen} ref={searchButton} onClick={() => setSearchOpen(true)}><Search size={18}/></button>}
        </div>
        <div className="market-nav-actions">
          <LocaleMenu />
          <Link className="market-button market-post-link" href={posting.href}><Plus size={17} aria-hidden="true" />{posting.label} {posting.free && <FreeBadge />}</Link>
          <MarketplaceAccountLink locale={locale} label={t("dashboard")} header><ManualUatLink /></MarketplaceAccountLink>
        </div>
      </div>
  );

  return <AppBar data-home-search-hidden={home&&pastTop&&!scrollingUp&&!searchFocused||undefined} data-desktop-bar-hidden={pastTop&&!scrollingUp||undefined} data-category-icons-hidden={categoryPage&&((pastTop&&!scrollingUp)||searchOpen||searchFocused)||undefined} data-listing-page={listingPage||undefined} data-listing-scrolled={!navigationState.pending&&listingPage&&shiftedFilters.shifted||undefined} component="header" color="inherit" elevation={0} position="sticky" className={"market-header" + (home ? " market-header-home" : "")}>
    <ArticleHeader locale={locale} readerNavigation={<MarketplaceNavigation locale={locale} compact />}>{navigation}</ArticleHeader>
    {home&&homeSearchScrolled&&<Link className="market-home-header-search market-width" {...mobileSearch}><Search size={18}/><span>Search marketplace</span></Link>}
    <div className="market-desktop-section-navigation"><SectionNavigation locale={locale} links={sectionLinks.map(([path,key])=>({path,label:t(key)}))}/></div>
    <div className="market-header-shortcuts"><MarketplaceShortcuts locale={locale}/></div>
  </AppBar>;
}
