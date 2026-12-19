"use client";
import {LocationCurrency} from "@/components/ui/location-currency";

import {MaterialInput, MaterialSelect, MaterialTextarea} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";
import {Award, GraduationCap, Plus, Trash2} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import {ProfileFileDropzone} from "./file-dropzone";
import {FieldHelp} from "@/components/ui/field-help";
import {profileGuidance} from "./field-guidance";
import {ServedLocations} from "./served-locations";
import { MasterSelect } from "./master-select";
export { MasterSelect } from "./master-select";
import {
  type MasterKind,
  type ProfileField,
  siteLocales,
} from "@the-property-pillar/contracts";
import { PhoneInput } from "@/components/ui/phone-input";
import styles from "./profiles.module.css";

export type Option = {
  id: string;
  name: string;
  active?: boolean;
  parentId?: string | null;
  parent?: { name: string } | null;
  kind?: MasterKind;
  code?: string;
  sortOrder?: number;
  imageUrl?:string|null;
};
export type ProfileAsset = {
  id: string;
  field: string;
  originalName: string;
  category: string;
  visibility: string;
};
export type Values = Record<string, unknown>;
export type Completion = {
  percentage: number;
  completedSections: string[];
  incompleteSections: { key: string; missing: string[] }[];
  nextRecommendedActions: string[];
};
export type Profile = {
  id: string;
  role: import("@the-property-pillar/contracts").ProfileRole;
  revision: number;
  verification: string;
  listing?:{listed:boolean;status:string;checkedAt:string|null};
  values: Values;
  completion: Completion;
  selected: Option[];
  files: ProfileAsset[];
  account: { fullName: string; email: string | null; phone: string | null };
  history: {
    id: string;
    toState: string;
    reason: string | null;
    createdAt: string;
  }[];
};
const languageName = new Intl.DisplayNames(["en"], { type: "language" });
type FieldProps = {
  field: ProfileField;
  values: Values;
  profile: Profile;
  name?: string;
  error?: string;
  change: (key: string, v: unknown) => void;
  upload: (path: string, file: File) => Promise<Profile>;
  stageFile?: (path:string,file:File)=>void;
  pendingFiles?: Record<string,File>;
  onOption?:(option:Option)=>void;
  endAdornment?:ReactNode;
};
export function ProfileInput({
  field: f,
  values,
  profile,
  name = f.key,
  error,
  change,
  upload,
  stageFile,
  pendingFiles,
  onOption,
  endAdornment,
}: FieldProps) {
  const guidance=profileGuidance(f);
  const id = useId(),
    v = values[f.key],
    set = (value: unknown) => change(f.key, value);
  const [file, setFile] = useState<File | null>(null),
    [, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const attr = {
    id,
    "aria-label": f.label,
    required: f.required,
    "aria-invalid": !!error,
    "aria-describedby": error ? id + "-error" : undefined,
  };
  let input;
  if (f.master)
    input = (
      <MasterSelect
        id={id}
        errorId={error ? id + "-error" : undefined}
        kind={f.master}
        label={f.label}
        parent={f.parent ? String(values[f.parent] ?? "") : undefined}
        disabled={!!f.parent && !String(values[f.parent] ?? "")}
        multiple={f.kind === "masters"}
        value={v}
        selected={profile.selected}
        onChange={(value,option)=>{set(value);if(option)onOption?.(option);}}
      />
    );
  else if (f.kind === "rows") {
    const rows = Array.isArray(v) ? (v as Values[]) : [];
    const entry=f.key==="qualifications"?"qualification":f.key==="certifications"?"certification":"entry";
    const Icon=f.key==="qualifications"?GraduationCap:Award;
    input = (
      <div className={styles.rowCollection}>
        {!rows.length&&<div className={styles.rowEmpty}><Icon size={22} aria-hidden="true"/><span>{f.key==="qualifications"?"Add your education, degree or professional qualification.":f.key==="certifications"?"Add relevant licences and professional certifications.":"Add an entry to share these details."}</span></div>}
        {rows.map((row, i) => (
          <fieldset key={i} className={styles.rowCard}>
            <legend><Icon size={15} aria-hidden="true"/> {entry[0].toUpperCase()+entry.slice(1)} {i + 1}</legend>
            <div className={styles.rowFields}>
            {f.fields!.map((sub) => (
              <ProfileInput
                key={sub.key}
                field={sub}
                values={row}
                profile={profile}
                name={f.key + "." + sub.key + ":" + i}
                upload={upload}
                stageFile={stageFile}
                pendingFiles={pendingFiles}
                onOption={onOption}
                change={(k, n) =>
                  set(rows.map((r, j) => (j === i ? { ...r, [k]: n } : r)))
                }
              />
            ))}
            </div>
            <MuiButton
              type="button"
              className={styles.removeEntry}
              aria-label={`Remove ${entry} ${i+1}`}
              startIcon={<Trash2 size={14} aria-hidden="true"/>}
              onClick={() => set(rows.filter((_, j) => j !== i))}
            >
              Remove {entry}
            </MuiButton>
          </fieldset>
        ))}
        <MuiButton className={styles.addEntry} variant="outlined" startIcon={<Plus size={15} aria-hidden="true"/>} type="button" onClick={() => set([...rows, {}])}>
          Add {entry}
        </MuiButton>
      </div>
    );
  } else if (f.kind === "file") {
    const saved = profile.files.find(asset=>asset.field===name.split(":")[0] && (!name.includes(".") || !v || asset.id===v));
    input = <ProfileFileDropzone label={f.label} cover={f.key==="cover"} accept={f.use==="RESUME"?".pdf,.doc,.docx":f.use==="DOCUMENT"?".pdf,.jpg,.jpeg,.png,.webp":".jpg,.jpeg,.png,.webp"}
      saved={saved?"/api/v1/profiles/files/"+saved.id:undefined} file={pendingFiles?.[name]??file??undefined} error={failure}
      onChange={next=>{
        setFailure("");
        if(stageFile){stageFile(name,next);return;}
        setFile(next);
        setBusy(true);
        void upload(name,next).then(p=>{if(name.includes("."))set(p.files.find(a=>a.field===name)?.id);setFile(null);})
          .catch(e=>setFailure(e instanceof Error?e.message:"Upload failed.")).finally(()=>setBusy(false));
      }}/>;
  } else if (f.kind === "locations") {
    input = <ServedLocations label={f.label} value={v} onChange={set}/>;
  } else if (f.kind==="currency") {
    input=<LocationCurrency name={name} id={id} label={f.label} value={String(v??"")} onChange={set}/>;
  } else if (
    ["select", "many", "language", "languages", "boolean"].includes(
      f.kind,
    )
  ) {
    const options =
      f.kind.includes("language")
          ? siteLocales
          : f.kind === "boolean"
            ? ["Yes", "No"]
            : f.options!;
    const choiceLabel = (o: string) =>
      f.kind.includes("language") ? (languageName.of(o) ?? o) : o;
    const multi = f.kind === "many" || f.kind === "languages";
    const ids = Array.isArray(v) ? v.map(String) : [];
    input = multi ? (
      <div className={styles.chips}>
        {options.map((o) => (
          <MuiButton
            type="button"
            aria-pressed={ids.includes(o)}
            key={o}
            onClick={() =>
              set(ids.includes(o) ? ids.filter((i) => i !== o) : [...ids, o])
            }
          >
            {choiceLabel(o)}
          </MuiButton>
        ))}
      </div>
    ) : (
      <MaterialSelect
        {...attr}
        value={
          f.kind === "boolean"
            ? v === true
              ? "Yes"
              : v === false
                ? "No"
                : ""
            : String(v ?? "")
        }
        onChange={(e) =>
          set(
            !e.target.value
              ? null
              : f.kind === "boolean"
                ? e.target.value === "Yes"
                : e.target.value,
          )
        }
      >
        <option value="">Select {f.label.toLowerCase()}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {choiceLabel(o)}
          </option>
        ))}
      </MaterialSelect>
    );
  } else if (f.kind === "phone")
    input = (
      <PhoneInput
        {...attr}
        name={name}
        placeholder={guidance.placeholder}
        value={String(v ?? "")}
        onChange={set}
      />
    );
  else if (f.kind === "long")
    input = (
      <MaterialTextarea
        {...attr}
        maxLength={5000}
        placeholder={guidance.placeholder}
        value={String(v ?? "")}
        onChange={(e) => set(e.target.value)}
      />
    );
  else {
    const numeric = [
      "integer",
      "number",
      "years",
      "months",
      "year",
      "latitude",
      "longitude",
    ].includes(f.kind);
    input = (
      <MaterialInput
        {...attr}
        placeholder={guidance.placeholder}
        endAdornment={endAdornment}
        type={
          numeric
            ? "number"
            : ["date", "month", "email", "url"].includes(f.kind)
              ? f.kind
              : "text"
        }
        min={
          numeric
            ? f.kind === "latitude"
              ? -90
              : f.kind === "longitude"
                ? -180
                : f.kind === "year"
                  ? 1800
                  : 0
            : undefined
        }
        max={
          f.kind === "latitude"
            ? 90
            : f.kind === "longitude"
              ? 180
              : f.kind === "months"
                ? 11
                : f.kind === "years"
                  ? 100
                  : f.kind === "year"
                    ? new Date().getFullYear()
                    : undefined
        }
        step={
          numeric
            ? ["integer", "years", "year", "months"].includes(f.kind)
              ? 1
              : "any"
            : undefined
        }
        value={String(v ?? "")}
        onChange={(e) =>
          set(
            e.target.value === ""
              ? null
              : numeric
                ? Number(e.target.value)
                : e.target.value,
          )
        }
      />
    );
  }
  return (
    <div id={"profile-field-" + name} tabIndex={-1} className={styles.field} data-incomplete={Boolean(error)||undefined} data-rows={f.kind==="rows"||undefined} data-cover={f.key==="cover"||undefined} data-inline-action={endAdornment?true:undefined}>
      <div className={styles.fieldLabel}><label htmlFor={id}>
        {f.label}
        {f.required ? <b aria-label="required"> *</b> : <small> (optional)</small>}
      </label>{guidance.help&&<FieldHelp label={f.label}>{guidance.help}</FieldHelp>}</div>
      {input}
      {error && (
        <small id={id + "-error"} role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
