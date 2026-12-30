import {localePrefix} from "@the-property-pillar/contracts";
import {FreeBadge} from "@/components/ui/free-badge";
import {directories, isDirectory, marketplaceArtwork, propertyListingDefaults} from "@/config/marketplace";
import {professionalEnquiryHref, propertyEnquiryHref, publicTasks, type PublicTaskPath} from "@/config/public-tasks";
import Image from "next/image";
import styles from "./public-task.module.css";
import {redirect} from "next/navigation";
import type {AppLocale} from "@/i18n/config";
import {MarketplaceBreadcrumbs, MarketplaceShell} from "./marketplace-shell";
import {getTranslations} from "next-intl/server";
import {PublicTask} from "./public-task";
import {ReportProblem} from "./property-report";
import {JobApplication} from "@/features/jobs/job-application";

export type TaskSearchParams = Record<string, string | string[] | undefined>;

export async function PublicTaskPage({locale, path, query}: {locale: AppLocale; path: PublicTaskPath; query: TaskSearchParams}) {
  if (path === "finance-services/apply") redirect(`${localePrefix(locale)}/finance-services#loan-enquiry`);
  const t = await getTranslations("Site");
  const task = publicTasks[path];
  const project = path === "properties/enquire" && query.kind === "project";
  const id = typeof query.record === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(query.record) ? query.record : undefined;
  if (path === "materials/request-quote") redirect(id ? `${localePrefix(locale)}/materials/${encodeURIComponent(id)}?enquire=${encodeURIComponent(id)}` : `${localePrefix(locale)}/materials`);
  if (path === "properties/enquire" && !project) redirect(id ? propertyEnquiryHref(locale, id) : `${localePrefix(locale)}/properties`);
  const title = typeof query.title === "string" ? query.title.trim().slice(0, 160) : undefined;
  const data: Record<string, unknown> = {};
  if (path === "properties/enquire") {
    data.projectId = id ?? "";
    data.inquiryType = "CALLBACK";
  }
  if (path === "jobs/apply" && id) data.jobId = id;
  if (path === "professionals/request") redirect(id ? professionalEnquiryHref(locale, id) : `${localePrefix(locale)}/professionals`);
  if (path === "properties/save-search") {
    if (typeof query.city === "string") data.city = query.city.trim().slice(0, 80);
    if (query.intent === "SALE" || query.intent === "RENT") data.listingIntent = query.intent;
  }
  const parent = task.directory ? {href: `${localePrefix(locale)}/${task.directory}`, title: t(isDirectory(task.directory) ? directories[task.directory].title : "finance")} : undefined;
  const listing = path === "post-property";
  const projectListing = listing && query.kind === "project" && !query.draft;
  const materialListing = path === "materials/add-product";
  if (listing) Object.assign(data, propertyListingDefaults(query.category === "COMMERCIAL" ? "COMMERCIAL" : "RESIDENTIAL"));
  const intro = (listing || materialListing) && <header className={`${styles.listingHero} ${materialListing ? styles.materialHero : ""}`}>
    <Image src={materialListing ? "/images/banners/construction-materials-v1.webp" : marketplaceArtwork.hero} fill priority sizes="100vw" alt={materialListing ? "Cement, bricks, steel, tiles and pipes for construction" : ""} />
    <div className={`market-width ${styles.listingIntro}`}>
      <MarketplaceBreadcrumbs locale={locale} homeIcon parent={materialListing ? parent : undefined} current={t(task.title)} />
      <h1 id="public-task-title">{materialListing ? t(task.title) : <>{locale === "en" || locale === "hi" ? t.rich("postPropertyHeading", {em: text => <em>{text}</em>}) : t(task.title)} <FreeBadge /></>}</h1>
      <p>{materialListing ? "Showcase your construction materials with clear photos, specifications and pricing." : t("postPropertyIntro")}</p>
    </div>
  </header>;
  return <MarketplaceShell fullWidthIntro={intro}>
    {!listing && !materialListing && <MarketplaceBreadcrumbs locale={locale} parent={parent} current={t(task.title)} />}
    {path === "jobs/apply" ? <JobApplication locale={locale} jobId={id}/> : path === "support/report" ? <ReportProblem autoOpen/> : <PublicTask key={projectListing ? `project-${id ?? "new"}` : path} initialProjectListing={projectListing} projectId={projectListing ? id : undefined} locale={locale} path={path} initial={{title, data}} project={project} />}
  </MarketplaceShell>;
}
