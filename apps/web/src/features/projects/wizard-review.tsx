"use client";
import Image from "next/image";
import Button from "@mui/material/Button";
import {
  MapPin,
  Building2,
  CalendarDays,
  Pencil,
  CheckCircle2,
} from "lucide-react";
import { imageSource } from "@/lib/image-source";
import type { Option } from "@/features/profiles/controls";
import { WizardField } from "./wizard-fields";
import { AssetList, type Assets } from "./wizard-media";
import {
  formatPrice,
  plainText,
  str,
  type Data,
  type Errors,
  type RecordDraft,
} from "./wizard-model";
import styles from "./wizard.module.css";

export function ProjectReview({
  values,
  description,
  configurations,
  media,
  amenities,
  videos,
  assets,
  company,
  known,
  edit,
  change,
  errors,
  busy,
}: {
  values: Data;
  description: string;
  configurations: RecordDraft[];
  media: RecordDraft[];
  amenities: RecordDraft[];
  videos: RecordDraft[];
  assets: Assets;
  company: string;
  known: Option[];
  edit: (step: number) => void;
  change: (k: string, v: unknown) => void;
  errors: Errors;
  busy: boolean;
}) {
  const images = media.filter((r) => !r.removed),
    cover = images.find((r) => r.category === "Cover"),
    name = (key: string) =>
      known.find((o) => o.id === values[key])?.name ||
      str(values[key === "cityId" ? "cityName" : "localityName"]);
  const publicDocuments = assets.documents.filter(
    (d) =>
      d.visibility === "PUBLIC" &&
      [
        "Brochure",
        "Price list",
        "Project fact sheet",
        "Marketing document",
      ].includes(str(d.category)) &&
      (d.category !== "Price list" || d.current === true),
  );
  return (
    <div className={styles.stack}>
      <p className={styles.hint}>
        Review the information visitors will see after admin approval. Private
        registration documents and internal notes are excluded.
      </p>
      <article className={styles.preview}>
        {cover && (
          <div className={styles.cover}>
            <Image
              src={imageSource(str(cover.url))}
              alt={str(cover.alt) || str(values.name)}
              fill
              sizes="(max-width: 768px) 100vw, 900px"
              unoptimized
            />
          </div>
        )}
        <div className={styles.previewBody}>
          <div className={styles.sectionHeading}>
            <span className={styles.badge}>
              {str(values.category)} · {str(values.projectType)}
            </span>
            <Button
              type="button"
              disabled={busy}
              onClick={() => edit(1)}
              startIcon={<Pencil size={14} />}
            >
              Edit details
            </Button>
          </div>
          <h2>{str(values.name)}</h2>
          <p>
            <Building2 size={17} /> {company}
          </p>
          <p>
            <MapPin size={17} />{" "}
            {[
              name("localityId"),
              name("cityId"),
              known.find((o) => o.id === values.countryId)?.name,
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
          {values.address ? <p>{str(values.address)}</p> : null}
          <p className={styles.price}>
            {values.priceOnRequest
              ? "Price on request"
              : formatPrice(values.startingPrice, values.currency)}
            {!values.priceOnRequest && Number(values.maximumPrice) > 0
              ? " – " + formatPrice(values.maximumPrice, values.currency)
              : ""}
          </p>
        </div>
      </article>
      <section className={styles.card}>
        <div className={styles.sectionHeading}>
          <h3>
            <CalendarDays size={18} /> Registration & timeline
          </h3>
          <Button type="button" disabled={busy} onClick={() => edit(2)}>
            Edit
          </Button>
        </div>
        <dl className={styles.facts}>
          {Object.entries({
            "Construction stage": str(values.constructionStatus).replaceAll(
              "_",
              " ",
            ),
            "RERA registration": values.registrationNumber,
            Authority: values.authority,
            [values.constructionStatus === "COMPLETED"
              ? "Completed"
              : "Expected possession"]:
              values.constructionStatus === "COMPLETED"
                ? values.completed
                : values.possession,
          }).map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{str(value) || "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={styles.card}>
        <div className={styles.sectionHeading}>
          <h3>Configurations & pricing</h3>
          <Button type="button" disabled={busy} onClick={() => edit(3)}>
            Edit
          </Button>
        </div>
        <div className={styles.configurationPreview}>
          {configurations
            .filter((r) => !r.removed && r.active !== false)
            .map((row) => (
              <div key={row.clientId}>
                <strong>{str(row.name)}</strong>
                <p>
                  {["carpetArea", "builtUpArea", "superBuiltUpArea", "plotArea"]
                    .filter((k) => Number(row[k]) > 0)
                    .map(
                      (k) =>
                        `${row[k]} ${known.find((o) => o.id === row.areaUnitId)?.name || (row.areaUnit as Option | undefined)?.name || ""} (${k
                          .replace(/Area$/, "")
                          .replace(/([A-Z])/g, " $1")
                          .toLowerCase()})`,
                    )
                    .join(" · ")}
                </p>
                <p>
                  {row.priceMode === "ON_REQUEST"
                    ? "Price on request"
                    : formatPrice(row.startingPrice, row.currency)}
                  {row.priceMode === "RANGE"
                    ? " – " + formatPrice(row.maximumPrice, row.currency)
                    : ""}
                </p>
              </div>
            ))}
        </div>
      </section>
      <section className={styles.card}>
        <div className={styles.sectionHeading}>
          <h3>Photos & amenities</h3>
          <Button type="button" disabled={busy} onClick={() => edit(4)}>
            Edit
          </Button>
        </div>
        <div className={styles.gallery}>
          {images.map((row) => (
            <figure key={row.clientId}>
              <div>
                <Image
                  src={imageSource(str(row.url))}
                  alt={str(row.alt) || str(row.caption) || "Project image"}
                  fill
                  sizes="160px"
                  unoptimized
                />
              </div>
              <figcaption>
                {str(row.category)} · {str(row.classification)}
                {row.caption ? " · " + str(row.caption) : ""}
              </figcaption>
            </figure>
          ))}
        </div>
        <ul className={styles.chips}>
          {amenities
            .filter((r) => !r.removed)
            .map((row) => (
              <li key={row.clientId}>
                <CheckCircle2 size={14} />
                {known.find((o) => o.id === row.masterId)?.name ||
                  (row.master as Option | undefined)?.name ||
                  "Amenity"}{" "}
                · {str(row.status)}
              </li>
            ))}
        </ul>
        {videos.some((row) => !row.removed) && (
          <>
            <h4>Project videos</h4>
            <ul className={styles.assetList}>
              {videos
                .filter((row) => !row.removed)
                .map((row) => (
                  <li key={row.clientId}>
                    <a href={str(row.url)} target="_blank" rel="noreferrer">
                      {str(row.title)}
                    </a>
                    <small>{str(row.kind)}</small>
                  </li>
                ))}
            </ul>
          </>
        )}
        {(publicDocuments.length > 0 || assets.plans.length > 0) && (
          <>
            <h4>Public documents & plans</h4>
            <AssetList rows={[...publicDocuments, ...assets.plans]} />
          </>
        )}
      </section>
      <section className={styles.card}>
        <div className={styles.sectionHeading}>
          <h3>About this project</h3>
          <Button type="button" disabled={busy} onClick={() => edit(1)}>
            Edit
          </Button>
        </div>
        <p className={styles.description}>{plainText(description)}</p>
      </section>
      <WizardField
        name="contactMethod"
        label="Enquiry preference"
        values={values}
        change={change}
        errors={errors}
        required
        options={[
          "Project enquiry",
          "Request callback",
          "Site visit",
          "WhatsApp",
        ]}
      />
    </div>
  );
}
