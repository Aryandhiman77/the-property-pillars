"use client";
import {localePrefix} from "@the-property-pillar/contracts";
import Image from "next/image";
import Link from "next/link";
import {ArrowRight} from "lucide-react";
import {useTranslations} from "next-intl";
import {useDiscoveryLocation as useSiteLocation} from "@/features/location/use-discovery-location";
import {scopedLocationHref} from "@/features/location/discovery-location";
import styles from "./building-materials.module.css";

export function BuildingMaterials({locale}: {locale: string}) {
  const t = useTranslations("BuildingMaterials");
  const site = useTranslations("Site");
  const {place}=useSiteLocation();
  const catalogue = scopedLocationHref(`${localePrefix(locale)}/materials`,place);
  return <section id="building-materials" className={styles.section} aria-labelledby="building-materials-heading">
    <div className={`market-width ${styles.banner}`}>
      <div className={styles.copy}>
        <h2 id="building-materials-heading">{site("buildingMaterials")}</h2>
        <p>{t("description")}</p>
        <div className={styles.actions}>
          <Link href={`${catalogue}#material-catalogue`} className={styles.browse}>{t("browse")} <ArrowRight size={19} aria-hidden="true"/></Link>
        </div>
      </div>
      <div className={styles.photo}>
        <Image src="/images/daylight/building-materials-still-life.webp" alt="" fill sizes="(max-width: 680px) 100vw, 75vw"/>
      </div>
    </div>
  </section>;
}

