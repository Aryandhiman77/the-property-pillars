import {localePrefix} from "@the-property-pillar/contracts";
import Link from "next/link";
import {ArrowUpRight} from "lucide-react";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";
import {FeaturedProperties, HomeProperties} from "@/features/marketplace/directory";
import {loanRangeLabels} from "@/features/marketplace/loan-schedule";
import {LoanCalculator} from "@/features/marketplace/loan-calculator";
import {MarketSearch} from "@/features/home/market-search";
import {BuildingMaterials} from "@/features/home/building-materials";
import {MaterialCategorySection} from "@/features/materials/material-category-grid";
import {MarketplaceShortcuts,QuickExplore} from "@/features/home/quick-explore";
import {HomeMain} from "@/features/home/home-main";
import {PropertyListingBanner} from "@/features/home/property-listing-banner";
import {HeroCarousel} from "@/features/home/hero-carousel";
import {ExplorePropertyServices} from "@/features/home/property-home";
import {RecommendedProperties} from "@/features/home/recommended-properties";
import {FeaturedAccounts} from "@/features/marketplace/property-resources";
import {BrowseByBudget, TopBuilders, TopHomeArticles} from "@/features/home/home-discovery-sections";
import {isAppLocale} from "@/i18n/config";
import {SkilledWorkerCarousel} from "@/features/skilled-services/worker-discovery";
import {LocalMarketplace,LocalDirectory} from "@/features/home/local-marketplace";

export default async function HomePage({params}: {params: Promise<{locale: string}>}) {
  const {locale} = await params;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("Site");
  const prefix = localePrefix(locale);
  return (
      <HomeMain>
        <HeroCarousel fallback={<><h1 id="market-hero-title" data-motion="enter">{locale === "en" ? <>Find your<br /><em>next place.</em></> : t("homeTitle")}</h1>
          <p className="market-lead" data-motion="enter">{t("homeDescription")}</p></>} />
        <div className="market-width market-search-area" data-motion="enter">
          <MarketSearch locale={locale}/>
        </div>
      <div className="market-home-shortcuts"><MarketplaceShortcuts locale={locale} animate controls/></div>
        <QuickExplore locale={locale}/>
        <FeaturedProperties locale={locale} />
        <RecommendedProperties locale={locale} homepage />
        <HomeProperties locale={locale} />
        <FeaturedAccounts locale={locale} />
        <TopBuilders locale={locale} />
        <BrowseByBudget locale={locale} />
        <ExplorePropertyServices locale={locale} />
        <BuildingMaterials locale={locale} />
        <MaterialCategorySection locale={locale} strip/>
        <LocalDirectory locale={locale} kind="materials" title="Construction materials near you"/>
        <div className="market-width"><SkilledWorkerCarousel locale={locale}/></div>
        <LocalMarketplace locale={locale}/>
        <section className="market-width market-finance market-architecture-backdrop" aria-labelledby="home-loan-calculator" data-reveal-on-scroll>
          <div className="market-section-heading market-finance-heading">
            <div>
              <h2 id="home-loan-calculator">{t("loanCalculator")}</h2>
              <p>{t("loanDescription")}</p>
            </div>
            <Link className="market-finance-link" href={prefix + "/finance-services"}>
              {t("loanCalculator")} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <LoanCalculator locale={locale} initialRange={loanRangeLabels(locale)} headingAs="h3" homepage />
        </section>
        <TopHomeArticles locale={locale} />
        <PropertyListingBanner locale={locale} />
      </HomeMain>
  );
}
