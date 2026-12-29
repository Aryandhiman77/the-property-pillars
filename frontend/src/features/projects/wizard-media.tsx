"use client";
import {
  FileText,
  ShieldCheck,
} from "lucide-react";
import Button from "@mui/material/Button";
import { ImageUpload } from "@/features/dashboard/image-upload";
import {FileDropzone} from "@/components/ui/file-dropzone";
import {ProjectPhotos} from "./project-photos";
import type { MediaDrafts } from "@/features/dashboard/media-drafts";
import { MasterSelect, type Option } from "@/features/profiles/controls";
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
export type Assets = { documents: Data[]; plans: Data[];imageLimit?:number;pdfLimit?:number };
type RemoveAsset = (kind: AssetDraft["kind"], row: Data) => void;
export function CertificateUpload({
  removeAsset,
  assets,
  pending,
  update,
  busy,
}: {
  removeAsset: RemoveAsset;
  assets: Assets;
  pending: AssetDraft[];
  update: (rows: AssetDraft[]) => void;
  busy: boolean;
}) {
  return (
    <section className={styles.card}>
      <h3>
        <ShieldCheck size={18} /> Registration certificate (optional)
      </h3>
      <p className={styles.hint}>
        You can attach a private copy of the project RERA certificate.
      </p>
      <AssetPicker
        category="RERA certificate"
        pending={pending}
        update={update}
        busy={busy}
      />
      <AssetList
        onRemove={row => removeAsset("documents", row)} disabled={busy}
        rows={assets.documents.filter((r) => r.category === "RERA certificate")}
      />
    </section>
  );
}
export function ProjectMedia({
  removeAsset,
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
  removeAsset: RemoveAsset;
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
  return (
    <div className={styles.stack}>
      <ProjectPhotos media={media} setMedia={setMedia} drafts={drafts} busy={busy} error={errors.media} imageLimit={assets.imageLimit}/>
      <section className={styles.card}>
        <h2>Amenities</h2>
        <p className={styles.hint}>
          Select from the existing catalogue, then choose each amenity’s current
          status.
        </p>
        <MasterSelect
          kind="AMENITY"
          loadAll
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
      <MoreDetails title="Brochures and plans (optional)">
        <div className={styles.wide}>
          <p className={styles.hint}>
            You can add these now or return to this step later.
          </p>
          <div className={styles.documentGrid}>{(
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
              imageLimit={assets.imageLimit}
            />
          ))}</div>
          <AssetList
            onRemove={row => removeAsset(assets.plans.includes(row) ? "plans" : "documents", row)} disabled={busy}
            rows={[
              ...assets.documents.filter(
                (r) => r.category !== "RERA certificate",
              ),
              ...assets.plans,
            ]}
          />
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
function AssetPicker({category,pending,update,busy,imageLimit}:{category:string;pending:AssetDraft[];update:(rows:AssetDraft[])=>void;busy:boolean;imageLimit?:number}) {
  const plan=category==="Unit Floor Plan"||category==="Master Plan";
  const item=pending.find(row=>!row.savedId&&(row.metadata.category===category||row.metadata.planType===category));
  function select(file:File){
    const next:AssetDraft={clientId:requestId(),kind:plan?"plans":"documents",metadata:plan?{title:category,planType:category}:{title:category,category,visibility:category==="RERA certificate"?"PRIVATE":"PUBLIC",...(category==="Price list"?{current:true}:{})},...(plan?(file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf")?{pdf:file}:{image:file}):{file})};
    update([...pending.filter(row=>row!==item),next]);
  }
  return <div className={styles.assetPicker}>
    <FileDropzone label={category} accept={plan?".pdf,application/pdf,image/jpeg,image/png,image/webp":".pdf,application/pdf"} file={item?.file??item?.pdf??item?.image} disabled={busy} maxBytes={file=>file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf")?10485760:imageLimit} onChange={select}/>
    {item&&<>
      {category==="Price list"&&<WizardField name="documentDate" label="Price list date" required type="date" values={item.metadata} change={(key,value)=>update(pending.map(row=>row.clientId===item.clientId?{...row,metadata:{...row.metadata,[key]:value}}:row))}/>}
      <Button type="button" disabled={busy} onClick={()=>update(pending.filter(row=>row!==item))}>Remove selected file</Button>
    </>}
  </div>;
}
export function AssetList({ rows, onRemove, disabled }: { rows: Data[]; onRemove?: (row: Data) => void; disabled?: boolean }) {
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
          {onRemove && <Button type="button" disabled={disabled} aria-label={"Remove " + str(row.title)} onClick={() => onRemove(row)}>Remove</Button>}
        </li>
      ))}
    </ul>
  );
}
