import {localePrefix,type CatalogueEntry} from "@the-property-pillar/contracts";
import type {MetadataRoute} from "next";
import {discoveryMarkets} from "@/config/discovery";
import {locales} from "@/i18n/config";
import {collectCursorPages} from "@/lib/cursor-pages";

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://thepropertypillar.com"
).replace(/\/+$/, "");

const publicDirectoryPaths = [
  "",
  "/properties",
  "/dealers",
  "/materials",
  "/finance-services",
  "/professionals",
  "/jobs",
  "/workers",
  "/projects"
];

const intentPaths = (["buy", "rent"] as const).flatMap((intent) =>
  discoveryMarkets.flatMap((market) => [
    `/${intent}/${market.slug}`,
    ...market.localities.map(
      (locality) => `/${intent}/${market.slug}/${locality.slug}`
    )
  ])
);

const publicPaths = [...publicDirectoryPaths, ...intentPaths];

function languageAlternates(path: string) {
  return Object.fromEntries(
    locales.map((locale) => [locale, `${siteUrl}${localePrefix(locale)}${path}`])
  );
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categoryPaths=(await Promise.all(["properties","materials","professionals","workers","jobs"].map(async module=>{try{const base=(process.env.API_PROXY_TARGET??"http://127.0.0.1:4000").replace(/\/+$/,"");const items=await collectCursorPages<CatalogueEntry>(async cursor=>{const response=await fetch(base+"/api/v1/public/catalogue?"+new URLSearchParams({module,limit:"250",...(cursor?{cursor}:{})}),{signal:AbortSignal.timeout(3000),cache:"no-store"});if(!response.ok)throw new Error("Category feed unavailable");return (await response.json()).data;});return ["/categories/"+module,...items.map(row=>"/categories/"+module+"/"+row.id+"/"+encodeURIComponent(row.slug))];}catch{return [];}}))).flat();
  return [...new Set([...publicPaths,...categoryPaths])].flatMap((path) =>
    locales.map((locale) => ({
      url: `${siteUrl}${localePrefix(locale)}${path}`,
      changeFrequency: path === "" ? "weekly" as const : "daily" as const,
      priority: path === "" ? 1 : path.startsWith("/buy/") || path.startsWith("/rent/") ? 0.8 : 0.7,
      alternates: {languages: languageAlternates(path)}
    }))
  );
}
