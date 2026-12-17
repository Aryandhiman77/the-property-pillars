"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import {Suspense,useRef,useEffect} from "react";
import {ChevronDown, Globe2} from "lucide-react";
import {useLocale, useTranslations} from "next-intl";
import {usePathname, useSearchParams} from "next/navigation";
import {safeLoginReturn} from "@the-property-pillar/contracts";
import {locales, localeFlags, localeNames, localizePath, type AppLocale} from "@/i18n/config";
import "flag-icons/css/flag-icons.min.css";
import styles from "./locale-menu.module.css";

function LanguageLinks({current, articleSlug}: {current: AppLocale; articleSlug?: string}) {
  const pathname = usePathname();
  const query = useSearchParams().toString();

  return locales.map((locale) => {
    const params = new URLSearchParams(query);
    if (pathname === `${localePrefix(current)}/login` && params.has("next")) {
      const next = new URL(safeLoginReturn(params.get("next"), current), "https://login-return.invalid");
      params.set("next", localizePath(next.pathname, locale) + next.search + next.hash);
    }
    if(params.has("from")){
      const from=params.get("from")!;
      if(from.startsWith("/")&&!from.startsWith("//")){const target=new URL(from,"https://language.invalid");params.set("from",localizePath(target.pathname,locale)+target.search+target.hash);}
    }
    const href = articleSlug ? `${localePrefix(locale)}/articles/${encodeURIComponent(articleSlug)}` : localizePath(pathname, locale) + (params.size ? `?${params}` : "");
    return <a key={locale} href={href} hrefLang={locale} lang={locale} dir="auto"
      aria-current={locale === current ? "page" : undefined}
      onClick={(event) => {if (!articleSlug) event.currentTarget.hash = window.location.hash;}}>
      <span className={`fi fi-${localeFlags[locale]} ${styles.flag}`} aria-hidden="true" />
      <span>{localeNames[locale]}</span>
    </a>;
  });
}

export function LocaleMenu({articleSlug}: {articleSlug?: string} = {}) {
  const locale = useLocale() as AppLocale;
  const t = useTranslations("Site");
  const closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>()=>{if(closeTimer.current)clearTimeout(closeTimer.current);},[]);
  return <details data-language-selector className={styles.switcher}
    onPointerEnter={event=>{if(event.pointerType==="touch")return;if(closeTimer.current)clearTimeout(closeTimer.current);event.currentTarget.open=true;}}
    onPointerLeave={event=>{if(event.pointerType==="touch")return;const menu=event.currentTarget;closeTimer.current=setTimeout(()=>{if(!menu.contains(document.activeElement))menu.open=false;},180);}}
    onFocusCapture={()=>{if(closeTimer.current)clearTimeout(closeTimer.current);}}
    onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false;}} name="marketplace-header-menus" onKeyDown={(event) => {
    if (event.key === "Escape" && event.currentTarget.open) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector("summary")?.focus();
    }
  }}>
    <summary aria-label={`${locale.toUpperCase()} · ${t("language")}, ${localeNames[locale]}`}>
      <Globe2 size={17} aria-hidden="true" />{locale.toUpperCase()}<ChevronDown size={12} aria-hidden="true" />
    </summary>
    <div className={styles.options} data-motion="popover">
      <Suspense><LanguageLinks current={locale} articleSlug={articleSlug} /></Suspense>
    </div>
  </details>;
}
