import {localeHome} from "@the-property-pillar/contracts";
import Link from "next/link";
import {ChevronRight, House} from "lucide-react";
import {useTranslations} from "next-intl";
import styles from "./marketplace-breadcrumbs.module.css";

export function MarketplaceBreadcrumbs({locale, parent, parents, current, homeIcon}: {
  locale: string; parent?: {title: string; href: string}; parents?: {title:string;href:string}[]; current: string; homeIcon?: boolean;
}) {
  const t = useTranslations("Site");
  return <nav className={styles.trail} aria-label="Breadcrumb">
    <ol><li><Link href={localeHome(locale)}>{homeIcon && <House size={15} aria-hidden="true" />} {t("home")}</Link></li>
      {(parents??(parent?[parent]:[])).map(item=><li key={item.href}><ChevronRight aria-hidden="true" size={13} /><Link href={item.href}>{item.title}</Link></li>)}
      <li><ChevronRight aria-hidden="true" size={13} /><span aria-current="page">{current}</span></li>
    </ol>
  </nav>;
}
