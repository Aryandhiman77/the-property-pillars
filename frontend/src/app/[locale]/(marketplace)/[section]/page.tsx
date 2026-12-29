import {localePrefix} from "@the-property-pillar/contracts";
import {ProjectsDirectory} from "@/features/projects/public-pages";
import {BuildersDirectory} from "@/features/marketplace/builders-directory";
import {marketplaceMetadata} from "@/features/marketplace/metadata";

export async function generateMetadata({params,searchParams}:{params:Promise<{locale:string;section:string}>;searchParams:Promise<TaskSearchParams>}) {
  const {locale,section}=await params;return marketplaceMetadata(section,await searchParams,locale);
}
import Link from "next/link";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {notFound} from "next/navigation";
import {directories, isDirectory} from "@/config/marketplace";
import {directoryTasks, isPublicTask, publicTaskHref, publicTasks} from "@/config/public-tasks";
import {countryName} from "@/config/listing-geography";
import {MarketplaceDirectory} from "@/features/marketplace/directory";
import {LocationTitle} from "@/features/location/location-title";
import {MarketSearch} from "@/features/home/market-search";
import {readPropertySearch} from "@/features/home/property-search-params";
import {readDealerSearch} from "@/features/home/dealer-search-params";
import {readMaterialSearch} from "@/features/home/material-search-params";
import design from "@/features/marketplace/listing-results.module.css";
import {loanRangeLabels} from "@/features/marketplace/loan-schedule";
import {LoanCalculator} from "@/features/marketplace/loan-calculator";
import {LoanEligibility} from "@/features/marketplace/loan-eligibility";
import {getHomeLoanArticles, HomeLoanArticlesLink, HomeLoanReading} from "@/features/marketplace/home-loan-reading";
import {HomeLoanHero} from "@/features/marketplace/home-loan-hero";
import {LoanSectionNav} from "@/features/marketplace/loan-section-nav";
import {MarketplaceBreadcrumbs, MarketplaceShell} from "@/features/marketplace/marketplace-shell";
import {PublicTaskPage, type TaskSearchParams} from "@/features/marketplace/public-task-page";
import {isAppLocale} from "@/i18n/config";
import {RecruitmentActions} from "@/features/jobs/recruitment-actions";

export default async function MarketplacePage({params, searchParams}: {
  params: Promise<{locale: string; section: string}>;
  searchParams: Promise<TaskSearchParams>;
}) {
  const {locale, section} = await params;
  const query = await searchParams;
  const {city, intent, country, category, type, q} = query;
  if (!isAppLocale(locale)) notFound();
  setRequestLocale(locale);
  if(section==="builders") return <MarketplaceShell><BuildersDirectory locale={locale}/></MarketplaceShell>;
  if(section==="projects") return <MarketplaceShell><ProjectsDirectory locale={locale} query={query}/></MarketplaceShell>;
  if (isPublicTask(section)) return <PublicTaskPage locale={locale} path={section} query={query} />;
  if (!isDirectory(section) && section !== "finance-services") notFound();
  const financing = section === "finance-services";
  const loanArticles = financing ? getHomeLoanArticles(locale) : Promise.resolve([]);
  const info = financing
    ? {title: "homeLoansIndia", hint: "loanDescription"}
    : directories[section];
  const t = await getTranslations("Site");
  const [primary, ...secondary] = directoryTasks[section] ?? [];
  const propertyFilters = section === "dealers" ? readDealerSearch(query) : section === "materials" ? readMaterialSearch(query) : readPropertySearch(query);
  const page = typeof query.page === "string" && /^\d{1,5}$/.test(query.page) ? Math.max(1, Math.min(10_000, Number(query.page))) : 1;
  const sort = typeof query.sort === "string" && (section === "dealers" ? ["match", "newest", "name", "listings", "experience"] : ["match", "newest", "price-low", "price-high","area-low","area-high"]).includes(query.sort) ? query.sort : "match";
  const action = {label: t(publicTasks[primary].title), href: publicTaskHref(locale, primary)};
  return (
    <MarketplaceShell fullWidthIntro={financing && <>
      <div className="market-width"><MarketplaceBreadcrumbs locale={locale} current={t(info.title)} /></div>
      <HomeLoanHero />
    </>}>
      {!financing && <MarketplaceBreadcrumbs locale={locale} current={t(info.title)} />}
      {!financing && section !== "properties" && section !== "dealers" && section !== "materials" && <header className={design.heading}>
        <div><h1>{financing?t(info.title):<LocationTitle title={t(section==="workers"?"workers":section==="professionals"?"professionals":info.title)}/>}</h1><p>{t(info.hint)}</p>{section!=="jobs"&&<Link className="market-text-link" href={action.href}>{action.label}</Link>}</div>
        <MarketSearch locale={locale} compact simple/>
      </header>}
      {section==="jobs"&&<RecruitmentActions locale={locale}/>}
      {section !== "properties" && section !== "dealers" && secondary.length > 0 && <nav className="market-task-links" aria-label="Start a marketplace task">
        {secondary.map((path) => <Link key={path} className="market-text-link" href={publicTaskHref(locale, path)}>{t(publicTasks[path].title)}</Link>)}
        {section === "jobs" && <Link className="market-text-link" href={`${localePrefix(locale)}/workers`}>{t("findWorkers")}</Link>}
      </nav>}
      {financing ? <>
        <LoanSectionNav>
          <a href="#emi-calculator">{t("loanCalculator")}</a><a href="#bank-offers">Bank offers</a>
          <a href="#eligibility">{t("checkLoanEligibility")}</a><a href="#loan-faqs">FAQs</a><HomeLoanArticlesLink articles={loanArticles} />
          <a href="#loan-enquiry" aria-haspopup="dialog">{action.label}</a>
        </LoanSectionNav>
        <LoanCalculator locale={locale} amount={typeof query.amount === "string" ? query.amount : undefined}
          initialRange={loanRangeLabels(locale, typeof query.currency === "string" ? query.currency : undefined)} />
        <LoanEligibility locale={locale} />
        <HomeLoanReading locale={locale} articles={loanArticles} />
      </> : (
        <MarketplaceDirectory key={JSON.stringify([section, city, intent, country, category, type, q, propertyFilters, page, sort])} kind={section} locale={locale} propertyFilters={propertyFilters} initialPage={page} initialSort={sort} initialGridView={query.view!=="list"}
          initialCity={typeof city === "string" ? city.slice(0, 120) : ""} initialIntent={intent === "SALE" || intent === "RENT" || intent==="LEASE" ? intent : ""}
          initialKeyword={typeof q === "string" ? q.slice(0, 120) : ""}
          initialCountry={typeof country === "string" && countryName(country.toUpperCase()) ? country.toUpperCase() : ""}
          initialCategory={typeof category === "string" ? category.slice(0, 100) : ""} initialPropertyType={typeof type === "string" ? type.slice(0, 80) : ""} />
      )}
    </MarketplaceShell>
  );
}
