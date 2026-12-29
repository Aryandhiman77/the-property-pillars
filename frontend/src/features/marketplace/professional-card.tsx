"use client";
import { memo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, MapPin, Phone, UserRound } from "lucide-react";
import { localePrefix } from "@the-property-pillar/contracts";
import { imageSource } from "@/lib/image-source";
import type { Listing } from "./directory";
import { PropertyContact } from "./property-contact";
import {CatalogueLabel} from "./catalogue-label";
import css from "./professional-card.module.css";

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
export const ProfessionalCard = memo(function ProfessionalCard({
  item,
  locale,
  listView = false,
}: {
  item: Listing;
  locale: string;
  listView?: boolean;
}) {
  const data = item.data,
    business = data.businessProfile as
      | {
          name?: string;
          logo?: string;
          about?: string;
          yearsExperience?: number;
        }
      | undefined;
  const [badPhoto, setBadPhoto] = useState(false);
  const name = text(data.personName) || item.title;
  const practice = text(data.practiceName) || business?.name;
  const designation = text(data.designation),
    category = text(data.serviceType) || "Professional";
  const photo = imageSource(data.profileLogoUrl || business?.logo);
  const about =
    text(data.professionalAbout) || business?.about || item.description;
  const focus = text(data.serviceFocus),
    rera = text(data.reraNumber);
  const years =
    typeof data.yearsExperience === "number"
      ? data.yearsExperience
      : business?.yearsExperience;
  const place = [
    ...new Set([text(data.locality), text(data.city)].filter(Boolean)),
  ].join(", ");
  const distance =
    typeof data.approximateDistanceKm === "number"
      ? `${data.approximateDistanceKm.toLocaleString(locale, { maximumFractionDigits: 1 })} km away`
      : "";
  const advertiserId = text(data.advertiserId),
    masked = text(data.contactPhoneMasked);
  const hasPhone =
    data.hasPhone === true && data.publicContactConsent !== false;
  const href = `${localePrefix(locale)}/${advertiserId ? `advertisers/${encodeURIComponent(advertiserId)}` : `professionals/${encodeURIComponent(item.id)}`}`;
  return (
    <article
      className={css.card}
      data-directory="professionals"
      data-listing-id={item.id}
      data-view={listView ? "list" : "grid"}
    >
      <div className={css.portrait}>
        <Link
          href={href}
          className={css.photo}
          aria-label={`View ${name} profile`}
        >
          {photo && !badPhoto ? (
            <Image
              src={photo}
              alt={`${name} profile photo`}
              fill
              sizes="96px"
              unoptimized
              onError={() => setBadPhoto(true)}
            />
          ) : (
            <UserRound size={38} aria-hidden="true" />
          )}
        </Link>
        <span
          className={css.category}
          data-tone={
            /commercial/i.test(category)
              ? "blue"
              : /consult/i.test(category)
                ? "green"
                : "gold"
          }
        >
          <CatalogueLabel kind="PROFESSIONAL_CATEGORY" value={category}/>
        </span>
      </div>
      <header className={css.identity}>
        <h2>
          <Link href={href}>{name}</Link>
        </h2>
        {(practice || designation) && (
          <p>
            <span className={css.designation}>
              {designation}
              {designation && practice ? " · " : ""}
            </span>
            {practice}
          </p>
        )}
      </header>
      {focus && <span className={css.focus}>{focus}</span>}
      {(years != null || rera) && (
        <p className={css.credentials}>
          {years != null && (
            <span>
              {years}
              {years > 0 ? "+" : ""} {years === 1 ? "Yr" : "Yrs"} Exp
            </span>
          )}
          {rera && <span>RERA number provided ({rera})</span>}
        </p>
      )}
      <p className={css.about}>{about}</p>
      <PropertyContact
        id={item.id}
        locale={locale}
        professionalTitle={name}
        masked={hasPhone ? masked || "Contact available" : undefined}
        advertiser={
          advertiserId
            ? {
                id: advertiserId,
                phone: hasPhone,
                whatsapp: false,
                phoneEnquiry: hasPhone,
                whatsappEnquiry: false,
              }
            : undefined
        }
        actionsClassName={css.contact}
        renderActions={({ reveal, enquire, busy, canEnquire }) => (
          <>
            <div className={css.details}>
              {(place || distance) && (
                <p>
                  <MapPin size={13} aria-hidden="true" />
                  <span>{[place, distance].filter(Boolean).join(" · ")}</span>
                </p>
              )}
              {hasPhone && (
                <p>
                  <Phone size={13} aria-hidden="true" />
                  <bdi>{masked || "Number available"}</bdi>
                  <button
                    className={css.show}
                    type="button"
                    disabled={busy}
                    onClick={() => reveal("phone")}
                    aria-label={`Show ${name} phone number`}
                  >
                    <Eye size={12} />
                    Show
                  </button>
                </p>
              )}
            </div>
            <div className={css.actions}>
              {hasPhone && (
                <button
                  className={css.call}
                  type="button"
                  disabled={busy}
                  onClick={() => reveal("phone")}
                  aria-label={`Call ${name}`}
                >
                  <Phone size={13} />
                  Call
                </button>
              )}
              {canEnquire && (
                <button
                  className={css.book}
                  type="button"
                  disabled={busy}
                  onClick={enquire}
                  aria-haspopup="dialog"
                >
                  Book Consultation
                </button>
              )}
            </div>
          </>
        )}
      />
    </article>
  );
});
