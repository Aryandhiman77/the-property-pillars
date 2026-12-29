"use client";
import { localePrefix,workerRateBasis } from "@the-property-pillar/contracts";
import {CatalogueLabel} from "./catalogue-label";
import Image from "next/image";
import Link from "next/link";
import {ContentCardSkeleton} from "@/components/ui/content-skeleton";
import { memo, useState } from "react";
import { BadgeCheck, MapPin, UserRound } from "lucide-react";
import { imageSource } from "@/lib/image-source";
import type { Listing } from "./directory";
import { cost } from "./listing-price";
import { WorkerContactActions } from "@/features/skilled-services/worker-contact-actions";
import {
  useWorkerContact,
  workerServiceHref,
} from "@/features/skilled-services/worker-contact-context";
import styles from "./worker-card.module.css";

export const WorkerCard = memo(function WorkerCard({
  item,
  locale,
  listView = false,
}: {
  item: Listing;
  locale: string;
  listView?: boolean;
}) {
  const [badPhoto, setBadPhoto] = useState<string|null>(null),
    business = item.data.businessProfile as
      | {
          verified?: boolean;categories?:string[];
          logo?: string;
          name?: string;
          about?: string;
          workerAvailability?: {
            travel: boolean;
            busy: boolean;
            rating: number | null;
            reviewCount: number;
          };
        }
      | undefined;
  const availability = business?.workerAvailability,
    name = business?.name || item.title,
    photo = imageSource(business?.logo || item.data.profileLogoUrl),
    workerId = String(item.data.advertiserId ?? ""),
    href = `${localePrefix(locale)}/advertisers/${encodeURIComponent(workerId)}`;
  const trade = String(item.data.trade??business?.categories?.[0] ?? "Skilled worker"),
    place = [
      ...new Set(
        [item.data.locality, item.data.city, item.data.state].filter(
          (value) => typeof value === "string" && value,
        ),
      ),
    ].join(", ");
  const distance =
    typeof item.data.approximateDistanceKm === "number"&&Number.isFinite(item.data.approximateDistanceKm)&&item.data.approximateDistanceKm>=0
      ? item.data.approximateDistanceKm > 0
        ? `Approx. ${item.data.approximateDistanceKm} km away`
        : "Approx. 0 km · same service area"
      : null;
  const rate = cost(item, locale),
    about = business?.about || item.description,
    worker = {
      id: workerId,
      name,
      trade,
      locale,
      travel: availability?.travel,
      busy: availability?.busy || item.status === "BUSY",
    };
  const { state } = useWorkerContact(workerId),
    accepted =
      state && ["ACCEPTED", "EN_ROUTE", "ARRIVED"].includes(state.status);
  return (
    <article
      className={styles.card}
      data-directory="workers"
      data-listing-id={item.id}
      data-view={listView ? "list" : "grid"}
    >
      {accepted && (
        <Link
          className={styles.serviceOverlay}
          href={workerServiceHref(locale, state.id)}
          aria-label={`View your service with ${name}`}
        />
      )}
      <div className={styles.avatarArea}>
        <Link
          className={styles.avatar}
          href={href}
          aria-label={`View ${name} profile`}
        >
          {photo && badPhoto!==photo ? (
            <Image
              src={photo}
              fill
              sizes="80px"
              alt={`${name} profile photo`}
              unoptimized
              onError={() => setBadPhoto(photo)}
            />
          ) : (
            <UserRound size={30} aria-hidden="true" />
          )}
        </Link>
        <span className={styles.trade}><CatalogueLabel kind="TRADE" value={String(item.data.tradeId||trade)} fallback={trade}/></span>
      </div>
      <div className={styles.identity}>
        <h2>
          <Link href={href}>{name}</Link>
          {business?.verified && (
            <BadgeCheck size={15} aria-label="Verified skilled worker" />
          )}
        </h2>
        <span className={styles.headerTrade}><CatalogueLabel kind="TRADE" value={String(item.data.tradeId||trade)} fallback={trade}/></span>
        {worker.busy && <small className={styles.busy}>Busy</small>}
      </div>
      {rate && (
        <span className={styles.rate}>
          {rate} / {workerRateBasis(item.data.rateType) || (item.data.rateType==="Negotiable"?"Negotiable":"Service")}
        </span>
      )}
      <div className={styles.about}>
        <h3>About Me</h3>
        <p>{about || "View this worker’s profile for service details."}</p>
        {typeof availability?.rating==="number"&&Number.isFinite(availability.rating)&&availability.rating>=0&&availability.rating<=5&&Number.isInteger(availability.reviewCount)&&availability.reviewCount>=0 && (
          <small>
            {availability.rating.toFixed(1)} ★ ({availability.reviewCount}{" "}
            reviews)
          </small>
        )}
      </div>
      <div className={styles.details}>
        {(place || distance) && (
          <p className={styles.location}>
            <MapPin size={13} aria-hidden="true" />
            <span>{[place, distance].filter(Boolean).join(" · ")}</span>
          </p>
        )}
        <WorkerContactActions
          worker={worker}
          hasPhone={item.data.hasPhone === true}
          masked={String(item.data.contactPhoneMasked ?? "")}
          part="phone"
        />
      </div>
      <Link className={styles.profileLink} href={href}>View profile</Link>
      <WorkerContactActions
        worker={worker}
        hasPhone={item.data.hasPhone === true}
        part="buttons"
      />
    </article>
  );
});
export function SkilledWorkerCardSkeleton() {
  return <ContentCardSkeleton kind="worker"/>;
}
