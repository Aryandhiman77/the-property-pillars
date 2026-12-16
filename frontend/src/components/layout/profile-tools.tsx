import {localePrefix} from "@the-property-pillar/contracts";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {ChevronDown, Wrench} from "lucide-react";
import styles from "./profile-tools.module.css";

export function ProfileTools({locale, onNavigate, flat}: {locale: string; onNavigate?: () => void; flat?: boolean}) {
  const t = useTranslations("Site");
  const links = <>
    <Link href={`${localePrefix(locale)}/finance-services#emi-calculator`} onClick={onNavigate}>{t("loanCalculator")}</Link>
    <a href="#loan-enquiry" aria-haspopup="dialog" onClick={onNavigate}>{t("loanEnquiry")}</a>
    <Link href={`${localePrefix(locale)}/projects`} onClick={onNavigate}>{t("projects")}</Link>
    <Link href={`${localePrefix(locale)}/materials`} onClick={onNavigate}>{t("constructionMaterials")}</Link>
  </>;
  if (flat) return <nav className={styles.flat} aria-label={t("tools")}>{links}</nav>;
  return <details className={styles.tools}>
    <summary><Wrench size={16} />{t("tools")}<ChevronDown size={14} /></summary>
    {links}
  </details>;
}
