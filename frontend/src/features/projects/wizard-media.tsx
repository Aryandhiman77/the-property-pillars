"use client";
import {
  ImagePlus,
  FileText,
  ShieldCheck,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import Button from "@mui/material/Button";
import { ImageUpload } from "@/features/dashboard/image-upload";
import type { MediaDrafts } from "@/features/dashboard/media-drafts";
import { MasterSelect, type Option } from "@/features/profiles/controls";
import { MaterialInput } from "@/components/ui/material-fields";
import { requestId } from "@/lib/request-id";
import { sections } from "./editor-fields";
import { MoreDetails, WizardField } from "./wizard-fields";
import { str, type Data, type Errors, type RecordDraft } from "./wizard-model";
import styles from "./wizard.module.css";

export type AssetDraft = {
  clientId: string;
  kind: "documents" | "plans";
  metadata: Data;
  file?: File;
  image?: File;
  pdf?: File;
  savedId?: string;
};
export type Assets = { documents: Data[]; plans: Data[] };
export function CertificateUpload({
  assets,
  pending,
  update,
  busy,
}: {
  assets: Assets;
  pending: AssetDraft[];
  update: (rows: AssetDraft[]) => void;
  busy: boolean;
}) {
  return (
    <section className={styles.card}>
      <h3>
        <ShieldCheck size={18} /> Registration certificate
      </h3>
      <p className={styles.hint}>
        Upload the project RERA certificate for admin review. This document
        stays private; uploading it does not verify the project.
      </p>
      <AssetPicker
        category="RERA certificate"
        pending={pending}
        update={update}
        busy={busy}
      />
      <AssetList
        rows={assets.documents.filter((r) => r.category === "RERA certificate")}
      />
    </section>
  );
}
export function ProjectMedia({
  media,
  setMedia,
  amenities,
  setAmenities,
  videos,
  setVideos,
  drafts,
  assets,
  pending,
  setPending,
  errors,
  known,
  remember,
  busy,
}: {
  media: RecordDraft[];
  setMedia: (r: RecordDraft[]) => void;
  amenities: RecordDraft[];
  setAmenities: (r: RecordDraft[]) => void;
  videos: RecordDraft[];
  setVideos: (r: RecordDraft[]) => void;
  drafts: MediaDrafts;
  assets: Assets;
  pending: AssetDraft[];
  setPending: (r: AssetDraft[]) => void;
  errors: Errors;
  known: Option[];
  remember: (o: Option) => void;
  busy: boolean;
}) {
  const visible = media.filter((r) => !r.removed);
  function changeImage(row: RecordDraft, key: string, value: unknown) {
    setMedia(
      media.map((r) =>
        r.clientId === row.clientId
          ? { ...r, [key]: value }
          : key === "category" && value === "Cover" && r.category === "Cover"
            ? { ...r, category: "Other" }
            : r,
      ),
    );
  }
  return (
    <div className={styles.stack}>
      <section className={styles.card} data-field="media">
        <h2>
          <ImagePlus size={20} /> Project photos
        </h2>
        <p className={styles.hint}>
          Choose a cover and classify every image accurately. Photos upload when
          you save this step.
        </p>
        <ImageUpload
          label="Project photos"
          value={visible.map((r) => str(r.url)).join(", ")}
          maxFiles={30}
          purpose="builderProjects:mediaUrls"
          drafts={drafts}
          disabled={busy}
          onChange={(value) => {
            const urls = value ? value.split(", ") : [];
            const removed = media
              .filter((r) => !urls.includes(str(r.url)))
              .map((r) => ({ ...r, removed: true }));
            setMedia([
              ...urls.map((url, i) => ({
                ...(media.find((r) => r.url === url) ?? {
                  clientId: requestId(),
                  category: "Other",
                  classification: "",
                }),
                url,
                removed: false,
                sortOrder: i,
              })),
              ...removed,
            ]);
          }}
          renderImageField={(url, index) => {
            const row = visible.find((r) => r.url === url)!;
            const props = {
              values: row,
              change: (key: string, value: unknown) =>
                changeImage(row, key, value),
            };
            return (
              <div className={styles.imageDetails}>
                <WizardField
                  {...props}
                  name="category"
                  label="Image category"
                  required
                  options={
                    sections.media.find((f) => f.key === "category")!.options
                  }
                />
                <WizardField
                  {...props}
                  name="classification"
                  label="Image classification"
                  required
                  options={
                    sections.media.find((f) => f.key === "classification")!
                      .options
                  }
                />
                <Button
                  type="button"
                  size="small"
                  disabled={row.category === "Cover" || busy}
                  onClick={() => changeImage(row, "category", "Cover")}
                >
                  {row.category === "Cover" ? "Cover image" : "Set as cover"}
                </Button>
                <div className={styles.inline}>
                  <Button
                    type="button"
                    aria-label={`Move image ${index + 1} earlier`}
                    disabled={!index || busy}
                    onClick={() => reorder(-1)}
                  >
                    <ArrowUp size={15} />
                  </Button>
                  <Button
                    type="button"
                    aria-label={`Move image ${index + 1} later`}
                    disabled={index === visible.length - 1 || busy}
                    onClick={() => reorder(1)}
                  >
                    <ArrowDown size={15} />
                  </Button>
                </div>
                <MoreDetails title="Caption and accessibility">
                  <WizardField
                    {...props}
                    name="caption"
                    label="Caption"
                    placeholder="Describe this image"
                  />
                  <WizardField
                    {...props}
                    name="alt"
                    label="Alternative text"
                    placeholder="Explain what the image shows"
                  />
                </MoreDetails>
              </div>
            );
            function reorder(offset: number) {
              const ordered = [...visible];
              [ordered[index], ordered[index + offset]] = [
                ordered[index + offset],
                ordered[index],
              ];
              setMedia([
                ...ordered.map((r, i) => ({ ...r, sortOrder: i })),
                ...media.filter((r) => r.removed),
              ]);
            }
          }}
        />
        {errors.media && (
          <p className={styles.error} role="alert">
            {errors.media}
          </p>
        )}
      </section>
      <section className={styles.card}>
        <h2>Amenities</h2>
        <p className={styles.hint}>
          Select from the existing catalogue, then choose each amenity’s current
          status.
        </p>
        <MasterSelect
          kind="AMENITY"
          label="Add amenities"
          multiple
          value={amenities.filter((r) => !r.removed).map((r) => r.masterId)}
          selected={known}
          disabled={busy}
          onChange={(value, option) => {
            if (option) remember(option);
            const ids = value as string[];
            setAmenities([
              ...ids.map((id) => ({
                ...(amenities.find((r) => r.masterId === id) ?? {
                  clientId: requestId(),
                  masterId: id,
                  status: "",
                }),
                removed: false,
              })),
              ...amenities
                .filter((r) => !ids.includes(str(r.masterId)))
                .map((r) => ({ ...r, removed: true })),
            ]);
          }}
        />
        <div className={styles.amenities}>
          {amenities
            .filter((r) => !r.removed)
            .map((row) => (
              <div key={row.clientId} className={styles.amenity}>
                <strong>
                  {known.find((o) => o.id === row.masterId)?.name ??
                    (row.master as Option | undefined)?.name ??
                    "Amenity"}
                </strong>
                <WizardField
                  name="status"
                  label="Amenity status"
                  required
                  values={row}
                  options={["Available", "Proposed", "Under construction"]}
                  change={(key, value) =>
                    setAmenities(
                      amenities.map((r) =>
                        r.clientId === row.clientId
                          ? { ...r, [key]: value }
                          : r,
                      ),
                    )
                  }
                />
              </div>
            ))}
        </div>
        {errors.amenities && (
          <p className={styles.error} role="alert">
            {errors.amenities}
          </p>
        )}
      </section>
      <MoreDetails title="Brochures, plans and videos (optional)">
        <div className={styles.wide}>
          <p className={styles.hint}>
            You can add these now or later in advanced project management.
          </p>
          {(
            [
              "Brochure",
              "Price list",
              "Unit Floor Plan",
              "Master Plan",
            ] as const
          ).map((category) => (
            <AssetPicker
              key={category}
              category={category}
              pending={pending}
              update={setPending}
              busy={busy}
            />
          ))}
          <AssetList
            rows={[
              ...assets.documents.filter(
                (r) => r.category !== "RERA certificate",
              ),
              ...assets.plans,
            ]}
          />
          <Button
            type="button"
            disabled={busy}
            startIcon={<ImagePlus size={16} />}
            onClick={() =>
              setVideos([
                ...videos,
                {
                  clientId: requestId(),
                  title: "",
                  kind: "Project walkthrough",
                  url: "",
                  sortOrder: videos.length,
                },
              ])
            }
          >
            Add project video
          </Button>
          {videos
            .filter((r) => !r.removed)
            .map((row) => (
              <div className={styles.card} key={row.clientId}>
                <div className={styles.grid}>
                  <WizardField
                    name="title"
                    label="Video title"
                    required
                    placeholder="e.g. Project walkthrough"
                    values={row}
                    change={(k, v) =>
                      setVideos(
                        videos.map((r) =>
                          r.clientId === row.clientId ? { ...r, [k]: v } : r,
                        ),
                      )
                    }
                  />
                  <WizardField
                    name="kind"
                    label="Video type"
                    required
                    options={
                      sections.videos.find((f) => f.key === "kind")!.options
                    }
                    values={row}
                    change={(k, v) =>
                      setVideos(
                        videos.map((r) =>
                          r.clientId === row.clientId ? { ...r, [k]: v } : r,
                        ),
                      )
                    }
                  />
                  <WizardField
                    name="url"
                    label="YouTube or Vimeo link"
                    type="url"
                    placeholder="https://www.youtube.com/watch?v=…"
                    values={row}
                    change={(k, v) =>
                      setVideos(
                        videos.map((r) =>
                          r.clientId === row.clientId ? { ...r, [k]: v } : r,
                        ),
                      )
                    }
                  />
                </div>
                <ImageUpload
                  label="Upload project video"
                  kind="video"
                  maxFiles={1}
                  value={str(row.url).startsWith("http") ? "" : str(row.url)}
                  drafts={drafts}
                  purpose="builderProjects:videoUrl"
                  onChange={(url) =>
                    setVideos(
                      videos.map((r) =>
                        r.clientId === row.clientId ? { ...r, url } : r,
                      ),
                    )
                  }
                  disabled={busy}
                />
                <Button
                  type="button"
                  onClick={() =>
                    setVideos(
                      videos.map((r) =>
                        r.clientId === row.clientId
                          ? { ...r, removed: true }
                          : r,
                      ),
                    )
                  }
                >
                  Remove video
                </Button>
              </div>
            ))}
        </div>
      </MoreDetails>
    </div>
  );
}
function AssetPicker({
  category,
  pending,
  update,
  busy,
}: {
  category: string;
  pending: AssetDraft[];
  update: (rows: AssetDraft[]) => void;
  busy: boolean;
}) {
  const plan = category === "Unit Floor Plan" || category === "Master Plan";
  const item = pending.find(
    (r) =>
      !r.savedId &&
      (r.metadata.category === category || r.metadata.planType === category),
  );
  return (
    <div className={styles.assetPicker}>
      <label>
        <FileText size={17} /> {category}
        <MaterialInput
          type="file"
          aria-label={`Upload ${category}`}
          accept={
            plan
              ? "application/pdf,image/jpeg,image/png,image/webp"
              : "application/pdf"
          }
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const next: AssetDraft = {
              clientId: requestId(),
              kind: plan ? "plans" : "documents",
              metadata: plan
                ? { title: category, planType: category }
                : {
                    title: category,
                    category,
                    visibility:
                      category === "RERA certificate" ? "PRIVATE" : "PUBLIC",
                    ...(category === "Price list" ? { current: true } : {}),
                  },
              ...(plan
                ? file.type === "application/pdf"
                  ? { pdf: file }
                  : { image: file }
                : { file }),
            };
            update([...pending.filter((r) => r !== item), next]);
            e.target.value = "";
          }}
        />
      </label>
      {item && (
        <>
          <small>
            {(item.file ?? item.image ?? item.pdf)?.name} · Ready to upload on
            save
          </small>
          {category === "Price list" && (
            <WizardField
              name="documentDate"
              label="Price list date"
              required
              type="date"
              values={item.metadata}
              change={(key, value) =>
                update(
                  pending.map((r) =>
                    r.clientId === item.clientId
                      ? { ...r, metadata: { ...r.metadata, [key]: value } }
                      : r,
                  ),
                )
              }
            />
          )}
          <Button
            type="button"
            disabled={busy}
            onClick={() => update(pending.filter((r) => r !== item))}
          >
            Remove selected file
          </Button>
        </>
      )}
    </div>
  );
}
export function AssetList({ rows }: { rows: Data[] }) {
  if (!rows.length) return null;
  return (
    <ul className={styles.assetList}>
      {rows.map((row) => (
        <li key={str(row.id)}>
          <FileText size={16} />
          <a
            href={str(row.url || row.pdf || row.image)}
            target="_blank"
            rel="noreferrer"
          >
            {str(row.title)}
          </a>
          <small>
            {row.visibility === "PRIVATE"
              ? "Private · admin review"
              : "Uploaded"}
          </small>
        </li>
      ))}
    </ul>
  );
}
