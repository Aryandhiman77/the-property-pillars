import {notFound} from "next/navigation";
import {setRequestLocale} from "next-intl/server";
import {isAppLocale} from "@/i18n/config";
import {MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import {AudienceListings} from "@/components/layout/audience-listings";

export default async function BrowsePage({params, searchParams}: {
  params: Promise<{locale: string}>; searchParams: Promise<{audience?: string; category?: string; pick?: string; city?: string; country?: string}>;
}) {
  const [{locale}, query] = await Promise.all([params, searchParams]);
  if (!isAppLocale(locale) || !/^\d$/.test(query.audience || "") || !/^\d$/.test(query.category || "")) notFound();
  const audience = Number(query.audience), category = Number(query.category);
  if (audience > 3 || category > 6) notFound();
  setRequestLocale(locale);
  return <MarketplaceShell><AudienceListings key={audience + "-" + category} locale={locale} audience={audience} category={category} pick={query.pick} city={query.city?.slice(0,120)} country={query.country?.slice(0,2)} /></MarketplaceShell>;
}
