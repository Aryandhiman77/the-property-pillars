"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useTranslations} from "next-intl";
import {Search} from "lucide-react";
import {unlocalizedPath} from "@the-property-pillar/contracts";
import {useMobileSearchLink} from "@/features/home/mobile-search-link";
import styles from "./mobile-header-search.module.css";

export function MobileHeaderSearch({locale,allDevices=false}:{locale:string;allDevices?:boolean}){
 const search=useMobileSearchLink(locale),pathname=usePathname(),t=useTranslations("Site");
 return <Link {...search} className={`${styles.link}${allDevices?" "+styles.allDevices:""}`} data-mobile-header-search aria-label={t("search")} title={t("search")} onClick={event=>{if(unlocalizedPath(pathname)==="/search"){event.preventDefault();document.querySelector<HTMLInputElement>('main input[role="combobox"]')?.focus();}}}><Search size={20} aria-hidden="true"/></Link>;
}
