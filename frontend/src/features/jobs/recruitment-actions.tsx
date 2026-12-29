"use client";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {localePrefix} from "@the-property-pillar/contracts";
import {marketplaceTabLabels} from "@/i18n/marketplace-tab-labels";
import type {AppLocale} from "@/i18n/config";
import {publicTaskHref} from "@/config/public-tasks";
export function RecruitmentActions({locale}:{locale:AppLocale}){
 const t=useTranslations("Site");
 return <nav className="market-task-links" aria-label="Recruitment actions"><Link className="market-text-link" aria-current="page" href={`${localePrefix(locale)}/jobs`}>{marketplaceTabLabels(locale)[5]}</Link><Link className="market-text-link" href={publicTaskHref(locale,"jobs/post")}>{t("postJob")}</Link><Link className="market-text-link" href={`${localePrefix(locale)}/workers`}>{locale==="en"?"Hire a skilled worker":t("findWorkers")}</Link></nav>;
}
