import {localeHome, localePrefix} from "@the-property-pillar/contracts";
import Link from "next/link";
import {LocaleMenu} from "@/components/layout/locale-menu";
import {MarketplaceMobileNav} from "@/components/layout/marketplace-mobile-nav";
import {MarketplaceSessionProvider} from "@/features/auth/marketplace-session";
import {notFound} from "next/navigation";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {X} from "lucide-react";
import {safeLoginReturn} from "@the-property-pillar/contracts";
import {isAppLocale} from "@/i18n/config";
import {MarketSearch} from "@/features/home/market-search";
import "@/features/home/marketplace.css";
import styles from "@/features/home/market-search.module.css";

export default async function SearchPage({params, searchParams}: {
  params: Promise<{locale: string}>;
  searchParams: Promise<{from?: string}>;
}) {
  const [{locale}, {from}] = await Promise.all([params, searchParams]);
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Site");
  const home = localeHome(locale);
  const prefix = localePrefix(locale);
  const sourcePath = typeof from === "string" ? from.split(/[?#]/)[0].replace(/\/$/, "") || "/" : "";
  const closeHref = typeof from === "string" && safeLoginReturn(from, locale) === from &&
    (sourcePath === home || sourcePath.startsWith(prefix + "/")) && sourcePath !== prefix + "/search" ? from : home;
  return <MarketplaceSessionProvider><main className={`market ${styles.searchPage}`}>
    <div className={styles.pageInner}>
      <header className={styles.pageHead}><h1>{t("advancedSearch")}</h1>
        <div className={styles.pageActions}><LocaleMenu/><Link className={styles.closeSearchPage} replace href={closeHref} aria-label={t("close")}><X aria-hidden="true" size={22} /></Link></div>
      </header>
      <MarketSearch locale={locale} advanced />
    </div>
    <MarketplaceMobileNav locale={locale}/>
  </main></MarketplaceSessionProvider>;
}
