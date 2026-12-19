import {notFound} from "next/navigation";
import {setRequestLocale} from "next-intl/server";
import {isAppLocale} from "@/i18n/config";
import {MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import {WebsiteNotifications} from "@/features/marketplace/website-notifications";
export default async function NotificationPage({params}:{params:Promise<{locale:string}>}) {
  const {locale}=await params;if(!isAppLocale(locale))notFound();setRequestLocale(locale);
  return <MarketplaceShell><WebsiteNotifications locale={locale}/></MarketplaceShell>;
}
