import {setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";
import {isAppLocale} from "@/i18n/config";
import {MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import {RecommendedProperties} from "@/features/home/recommended-properties";
import {readPropertySearch} from "@/features/home/property-search-params";

export const metadata = {title: "Recommended properties", robots: {index: false, follow: true}};

export default async function RecommendedPage({params, searchParams}: {
  params: Promise<{locale: string}>;
  searchParams: Promise<{page?: string;place?:string|string[];country?:string;nearCity?:string;nearCounty?:string;nearState?:string;nearCountry?:string}>;
}) {
  const [{locale}, query] = await Promise.all([params, searchParams]);
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const page = /^\d+$/.test(query.page ?? "") ? Math.min(1000, Math.max(1, Number(query.page))) : 1;
  const location=new URLSearchParams(readPropertySearch({place:query.place}));
  if(query.country&&/^[A-Z]{2}$/.test(query.country))location.set("country",query.country);
  for(const key of ["nearCity","nearCounty","nearState","nearCountry"] as const){const value=query[key];if(typeof value==="string"&&value.trim()&&value.length<=120&&(key!=="nearCountry"||/^[A-Z]{2}$/.test(value)))location.set(key,value);}
  return <MarketplaceShell><RecommendedProperties locale={locale} page={page} locationQuery={location.toString()}/></MarketplaceShell>;
}
