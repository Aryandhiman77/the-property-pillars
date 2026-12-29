"use client";

import {MaterialInput, MaterialSelect, MaterialTextarea} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";
import {ScrollLoadMore} from "@/components/ui/scroll-load-more";
import { useState, useEffect } from "react";
import {
  catalogueKinds,type CatalogueKind,type CatalogueMetadata,
  masterKinds,
  parentKind,
  roleSections,
  type MasterKind,
} from "@the-property-pillar/contracts";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { MasterSelect, type Option, type Profile } from "./controls";
import styles from "./profiles.module.css";
import table from "@/features/dashboard/records-table.module.css";

import {CatalogueMetadataEditor} from "./catalogue-metadata-editor";
import {MaterialCategoryImport} from "@/features/materials/category-import";
import {ImageUpload} from "@/features/dashboard/image-upload";
import {useMediaDrafts} from "@/features/dashboard/media-drafts";
import {ProfessionalServiceReviews} from "./professional-services";
import {MasterDependencyReview} from "./master-dependency-review";

function label(s: string) {
  return s.toLowerCase().replaceAll("_", " ");
}
function usePage<T>(url: string, version: number) {
  const [items, setItems] = useState<T[]>([]),
    [after, setAfter] = useState<string | null>(null),
    [cursor, setCursor] = useState(""),
    [problem, setProblem] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    setCursor("");
    setItems([]);
    setAfter(null);
  }, [url, version]);
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    setProblem("");
    apiRequest<{ items: T[]; next: string | null }>(
      url + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
      { signal: c.signal },
    )
      .then((r) => {
        if (!c.signal.aborted) {
          setItems((old) =>
            cursor
              ? [
                  ...new Map(
                    [...old, ...r.items].map((i) => [
                      (i as { id: string }).id,
                      i,
                    ]),
                  ).values(),
                ]
              : r.items,
          );
          setAfter(r.next);
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setProblem(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [url, version, cursor]);
  return { items, problem, busy, more: after ? () => setCursor(after) : null };
}
export function MasterAdmin({materialCategoriesOnly=false,fixedKind,title}:{materialCategoriesOnly?:boolean;fixedKind?:MasterKind;title?:string}={}) {
  const media=useMediaDrafts();
  const [catalogue,setCatalogue]=useState<CatalogueMetadata>({}),[formVersion,setFormVersion]=useState(0);
  const [imageUrl,setImageUrl]=useState("");
  const [status,setStatus]=useState("");
  const [reviewReady,setReviewReady]=useState(false),[acknowledged,setAcknowledged]=useState(false);
  const managedKind=materialCategoriesOnly?"MATERIAL_CATEGORY":fixedKind;
  const [kind, setKind] = useState<MasterKind>(managedKind??"PROPERTY_CATEGORY"),
    [query, setQuery] = useState(""),
    [parent, setParent] = useState(""),
    [v, refresh] = useState(0);
  const [editing, edit] = useState<Option | null>(null),
    [name, setName] = useState(""),
    [code, setCode] = useState(""),
    [order, setOrder] = useState(0),
    [active, setActive] = useState(!["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"].includes(managedKind??"PROPERTY_CATEGORY"));
  const [problem, fail] = useState(""),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [saving, setSaving] = useState(false);
  const list = usePage<Option>(
    "/profiles/masters?" +
      new URLSearchParams({
        kind,
        all: "1",
        q: query,
        ...(status?{status}:{}),
        ...(parent ? { parentId: parent } : {}),
      }),
    v,
  );
  function start(o: Option | null) {
    setReviewReady(false);setAcknowledged(false);
    media.reset();setImageUrl(o?.imageUrl??"");setCatalogue(o?.catalogue??{});setFormVersion(value=>value+1);
    edit(o);
    setName(o?.name ?? "");
    setCode(o?.code ?? "");
    setOrder(o?.sortOrder ?? 0);
    setActive(o?.active ?? !["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"].includes(kind));
    setErrors({});
    fail("");
  }
  return (
    <section className={styles.panel}>
      <h1>{title??(materialCategoriesOnly?"Material categories":"Master data")}</h1>
      <details><summary>Master data and workflow boundaries</summary>
        <p>Category and type dictionaries, amenities, trades, skills, brands, selling units, area units and location records use this existing catalogue. Professional services retain their service management and review tools. Material browsing groups are category metadata; product types and variants use applicable product specifications. Job roles remain role/title attributes.</p>
        <p>Sale, Rent and Lease are separate transaction purposes in the existing posting selector. Identity verification, registration information provided, registration verification, approval and publication remain separate review states. Featured and sponsored placement are promotional states. Activating a master entry grants none of these statuses or permissions.</p>
        <p>Codes, identifiers and parent relationships are preserved on edit. Use deactivation for retired choices. Existing records are retained; deletion is not offered.</p>
      </details>
      {materialCategoriesOnly&&<MaterialCategoryImport onImported={()=>refresh(value=>value+1)}/>}
      <div className={styles.fields}>
        {!managedKind&&<label>
          Catalog
          <MaterialSelect
            aria-label="Catalog"
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as MasterKind);
              setParent("");
              setQuery("");
              setStatus("");
              start(null);
              setActive(!["PROFESSIONAL_CATEGORY","PROFESSIONAL_SUBCATEGORY"].includes(e.target.value));
            }}
          >
            {masterKinds.map((k) => (
              <option key={k} value={k}>
                {label(k)}
              </option>
            ))}
          </MaterialSelect>
        </label>}
        {parentKind[kind] && (
          <MasterSelect
            label="Parent"
            kind={parentKind[kind]!}
            value={parent}
            onChange={(id) => {
              setParent(String(id ?? ""));
              start(null);
            }}
          />
        )}
        <label>
          Search entries
          <MaterialInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label>Status<MaterialSelect aria-label="Entry status" value={status} onChange={event=>{setStatus(event.target.value);start(null);}}>
          <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>
        </MaterialSelect></label>
      </div>
      <details open={editing?true:undefined}><summary>{editing?"Edit entry":"Add master entry"}</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (saving) return;
          setSaving(true);
          try {
            await media.save(
              {...(catalogueKinds.some(value=>value===kind)?{catalogue}:{}),...(editing?{name,sortOrder:order,active,expectedUpdatedAt:editing.updatedAt,acknowledgeDependencies:acknowledged}:{name,code,sortOrder:order,kind,active,...(parent?{parentId:parent}:{})}),...(kind==="MATERIAL_CATEGORY"?{imageUrl:imageUrl||null}:{})},
              body=>apiRequest(
              "/profiles/masters" + (editing ? "/" + editing.id : ""),
              {
                method: editing ? "PATCH" : "POST",
                body,
              },
            ));
            start(null);
            refresh((i) => i + 1);
          } catch (e) {
            fail(e instanceof Error ? e.message : "Save failed");
            setErrors(e instanceof ApiClientError ? e.fieldErrors : {});
          } finally {
            setSaving(false);
          }
        }}
      >
        <fieldset>
          <legend>{editing ? "Edit entry" : "Add entry"}</legend>
          <div className={styles.fields}>
            <label>
              Name
              <MaterialInput
                aria-label="Name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <small role="alert">{errors.name}</small>
            </label>
            <label>
              Code
              <MaterialInput
                aria-label="Code"
                maxLength={kind==="MATERIAL_CATEGORY"?100:120}
                disabled={!!editing}
                required
                pattern="[a-zA-Z0-9_\-]+"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <small role="alert">{errors.code}</small>
            </label>
            <label>
              Sort order
              <MaterialInput
                aria-label="Sort order"
                required
                type="number"
                min="0"
                max="100000"
                value={order}
                onChange={(e) => setOrder(e.target.valueAsNumber)}
              />
            </label>
            {(
              <label>
                <MaterialInput
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />{" "}
                Active
              </label>
            )}
          </div>
          {editing&&<MasterDependencyReview key={editing.id} id={editing.id} onReady={setReviewReady}/>}
          {editing?.active&&!active&&<label style={{display:"block",marginBlock:12}}><MaterialInput type="checkbox" checked={acknowledged} onChange={event=>setAcknowledged(event.target.checked)}/> I reviewed the dependencies and understand that existing records will be retained and child selections may become unavailable.</label>}
          {catalogueKinds.some(value=>value===kind)&&<CatalogueMetadataEditor key={kind+formVersion} kind={kind as CatalogueKind} code={code} value={catalogue} onChange={setCatalogue} errors={errors}/>}
          {kind==="MATERIAL_CATEGORY"&&<div style={{maxWidth:400,marginBlock:18}}>
            <ImageUpload label="Category image" value={imageUrl} maxFiles={1} purpose="materialCategories:imageUrl" drafts={media} disabled={saving} onChange={setImageUrl}/>
            <p style={{fontSize:13}}>Recommended image size: <strong>400 × 300 px</strong> (4:3 landscape). Use a clear JPEG, PNG or WebP image. This image appears on supplier profiles and the homepage.</p>
            {errors.imageUrl&&<small role="alert">{errors.imageUrl}</small>}
            {media.progress&&<small role="status">{media.progress.phase} image… {media.progress.percent}%</small>}
          </div>}
          <p role="alert">{problem}</p>
          <MuiButton variant="contained" type="submit"
            disabled={saving || (!!editing&&!reviewReady) || (!!editing?.active&&!active&&!acknowledged) || (!editing && !!parentKind[kind] && !parent)}
          >
            Save entry
          </MuiButton>{" "}
          {editing && (
            <MuiButton type="button" onClick={() => start(null)}>
              Cancel edit
            </MuiButton>
          )}
        </fieldset>
      </form>
      </details>
      <div className={table.surface}><div className={table.scroll} role="region" aria-label="Master data table" tabIndex={0}><table className={table.table}><thead><tr><th>Name</th><th>Code</th><th>Parent</th><th>Status</th><th>Order</th><th>Actions</th></tr></thead><tbody>{list.items.map(o=><tr key={o.id}><td><strong>{o.name}</strong>{o.legacyAliasOf&&<small>Legacy alias of {o.legacyAliasOf}</small>}</td><td><code>{o.code||"\u2014"}</code></td><td>{o.parent?.name||"\u2014"}</td><td>{o.active?"Active":"Inactive"}</td><td>{o.sortOrder}</td><td><MuiButton type="button" onClick={()=>start(o)} aria-label={"Edit "+o.name}>Edit</MuiButton></td></tr>)}</tbody></table></div></div>
      <small aria-live="polite">
        {list.problem ||
          (list.busy
            ? "Loading entries..."
            : !list.items.length
              ? "No entries found."
              : "")}
      </small>
      <ScrollLoadMore load={list.more} busy={list.busy} error={list.problem}/>
    </section>
  );
}
export function ProfileReviews() {
  const [status, setStatus] = useState("PENDING"),
    [v, refresh] = useState(0),
    [p, setP] = useState<Profile | null>(null),
    [reason, setReason] = useState(""),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const list = usePage<{
    id: string;
    role: string;
    user: { fullName: string };
  }>("/profiles/reviews?status=" + status, v);
  function display(value: unknown): string {
    if (Array.isArray(value)) return value.map(display).join(", ");
    if (value && typeof value === "object")
      return Object.entries(value)
        .map(([k, v]) => k + " (" + display(v) + ")")
        .join(", ");
    return (
      p?.selected.find((o) => o.id === value)?.name ??
      p?.files.find((o) => o.id === value)?.originalName ??
      String(value ?? "")
    );
  }
  async function decide(decision: string) {
    if (!p || busy) return;
    setBusy(true);
    try {
      setP(
        await apiRequest<Profile>("/profiles/reviews/" + p.id, {
          method: "POST",
          body: { revision: p.revision, decision, reason },
        }),
      );
      setReason("");
      fail("");
      refresh((n) => n + 1);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Review failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <h1>Profile verification</h1>
      <ProfessionalServiceReviews/>
      <label>
        Review status{" "}
        <MaterialSelect
          aria-label="Review status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setP(null);
            fail("");
          }}
        >
          {[
            "PENDING",
            "CHANGES_REQUIRED",
            "VERIFIED",
            "REJECTED",
            "SUSPENDED",
          ].map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
        </MaterialSelect>
      </label>
      <div className={table.surface}><div className={table.scroll}><table className={table.table} aria-label="Profile reviews"><thead><tr><th>Profile</th><th>Role</th><th>Actions</th></tr></thead><tbody>
        {list.items.map((i) => (
          <tr key={i.id}><td>{i.user.fullName}</td><td>{label(i.role)}</td><td><MuiButton type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                setP(await apiRequest<Profile>("/profiles/reviews/" + i.id));
                fail("");
                setReason("");
              } catch (e) {
                fail(e instanceof Error ? e.message : "Could not load profile");
              } finally {
                setBusy(false);
              }
            }}
          >
            Review profile
          </MuiButton></td></tr>
        ))}
      </tbody></table></div></div>
      <ScrollLoadMore load={list.more} busy={list.busy} error={list.problem}/>
      <small>
        {list.problem ||
          (list.busy
            ? "Loading profiles..."
            : !list.items.length
              ? "No profiles in this status."
              : "")}
      </small>
      {p && (
        <article>
          <h2>{p.account.fullName}</h2>
          <p>
            {label(p.role)} &middot; {p.completion.percentage}% complete
            &middot; {label(p.verification)}
          </p>
          <p>
            {p.account.email} {p.account.phone}
          </p>
          {roleSections[p.role].map((s) => (
            <details key={s.title}>
              <summary>{s.title}</summary>
              <dl>
                {s.fields
                  .filter((f) => p.values[f.key] != null)
                  .map((f) => (
                    <div key={f.key}>
                      <dt>{f.label}</dt>
                      <dd>{display(p.values[f.key])}</dd>
                    </div>
                  ))}
              </dl>
            </details>
          ))}
          <h3>Documents and media</h3>
          {p.files.map((f) => (
            <p key={f.id}>
              <a
                href={"/api/v1/profiles/files/" + f.id}
                target="_blank"
                rel="noreferrer"
              >
                {f.originalName}
              </a>{" "}
              &middot; {label(f.field)}
            </p>
          ))}
          <h3>Review history</h3>
          {p.history.map((h) => (
            <p key={h.id}>
              {new Date(h.createdAt).toLocaleString()} &middot;{" "}
              {label(h.toState)} &middot; {h.reason}
            </p>
          ))}
          <label>
            Decision reason
            <MaterialTextarea
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className={styles.actions}>
            {(p.verification === "PENDING"
              ? [
                  ["VERIFIED", "Approve"],
                  ["CHANGES_REQUIRED", "Request changes"],
                  ["REJECTED", "Reject"],
                ]
              : p.verification === "VERIFIED"
                ? [["SUSPENDED", "Suspend"]]
                : p.verification === "SUSPENDED"
                  ? [["CHANGES_REQUIRED", "Request changes"]]
                  : []
            ).map(([key, text]) => (
              <MuiButton type="submit"
                key={key}
                disabled={
                  busy || (key !== "VERIFIED" && reason.trim().length < 5)
                }
                onClick={() => void decide(key!)}
              >
                {text}
              </MuiButton>
            ))}
          </div>
        </article>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
