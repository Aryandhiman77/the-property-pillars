import {localePrefix, unlocalizedPath} from "@the-property-pillar/contracts";
import Link from "next/link";
import {getTranslations} from "next-intl/server";
import {audienceMenus} from "./audience-menus";
import {MarketplaceDirectory} from "@/features/marketplace/directory";
import {ProjectsDirectory} from "@/features/projects/public-pages";
import {isDirectory} from "@/config/marketplace";
import {readPropertySearch} from "@/features/home/property-search-params";
import type {AppLocale} from "@/i18n/config";
import ui from "./audience-menu.module.css";

export async function AudienceListings({locale, audience, category, pick, city, country}: {locale: AppLocale; audience: number; category: number; pick?: string; city?: string; country?: string}) {
  const t = await getTranslations("Site");
  const articles = await getTranslations("Articles");
  const menus = audienceMenus(locale, t, articles("title"), city, country);
  const section = menus[audience]?.categories[category];
  if (!section) return <p>This section is unavailable.</p>;
  const links = [...new Map(section.columns.flatMap(column => column.links).map(link => [link.href, link])).values()];
  const listingLinks = links.filter(link => {
    const path = unlocalizedPath(new URL(link.href, "https://navigation.invalid").pathname).split("/");
    return path.length === 2 && isDirectory(path[1] ?? "");
  });
  const first = listingLinks[0];
  const all = first && new URL(first.href, "https://navigation.invalid");
  if (all) {
    const types = [...new Set(listingLinks.flatMap(link => new URL(link.href, "https://navigation.invalid").searchParams.getAll("type")))];
    all.searchParams.delete("type");
    all.searchParams.delete("featured");
    all.searchParams.delete("postedBy");
    all.searchParams.delete("construction");
    if (types.length) all.searchParams.set("types", types.join(","));
  }
  const allLink = all && {label: "All", href: all.pathname + all.search};
  const chosen = /^\d+$/.test(pick || "") ? listingLinks[Number(pick)] : undefined;
  const selected = chosen ?? allLink;
  const chipsHref = (index?: number) => `${localePrefix(locale)}/browse?` + new URLSearchParams({audience: String(audience), category: String(category), ...(index !== undefined ? {pick: String(index)} : {}), ...(city ? {city} : {}), ...(country ? {country} : {})});
  const url = selected && new URL(selected.href, "https://navigation.invalid");
  const kind = url?unlocalizedPath(url.pathname).split("/")[1]:undefined;
  const query = Object.fromEntries(url?.searchParams ?? []);
  return <>
    <nav className={ui.categoryPicker} aria-label={section.label}>
      {allLink && <Link className={ui.chipLink} aria-current={!chosen ? "page" : undefined} href={chipsHref()}>All</Link>}
      {links.map(link => listingLinks.includes(link)
        ? <Link className={ui.chipLink} key={link.href} aria-current={selected?.href === link.href ? "page" : undefined} href={chipsHref(listingLinks.indexOf(link))}>{link.label}</Link>
        : <Link className={ui.directLink} key={link.href} href={link.href}>{link.label}</Link>)}
    </nav>
    {kind === "projects" ? <ProjectsDirectory key={selected?.href} locale={locale} query={query} /> :
      kind && isDirectory(kind) && <MarketplaceDirectory key={selected?.href} kind={kind} locale={locale}
        initialCity={query.city || ""} initialCountry={query.country || ""} initialIntent={query.intent || ""}
        initialPropertyType={query.type || ""} initialKeyword={query.q || ""} initialCategory={query.category || ""}
        propertyFilters={readPropertySearch(query)} />}
  </>;
}
