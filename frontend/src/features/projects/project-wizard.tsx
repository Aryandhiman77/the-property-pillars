"use client";
import {ReraLookup} from "@/components/ui/rera-lookup";
import {localePrefix} from "@the-property-pillar/contracts";
import { useEffect, useRef, useState } from "react";
import {propertyTypeLabel} from "@the-property-pillar/contracts";
import Link from "next/link";
import Button from "@mui/material/Button";
import {
  Check,
  ArrowLeft,
  ArrowRight,
  Save,
  Send,
  Building2,
  LoaderCircle,
} from "lucide-react";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { requestId } from "@/lib/request-id";
import { LoadingRows } from "@/components/ui/loading-skeleton";
import { useLocationCurrency } from "@/components/ui/location-currency";
import { MaterialInput } from "@/components/ui/material-fields";
import {FieldHelp} from "@/components/ui/field-help";
import { SearchDropdown } from "@/components/ui/search-dropdown";
import type { Profile, Option } from "@/features/profiles/controls";
import {ProjectLocation} from "./project-location";
import { useMediaDrafts } from "@/features/dashboard/media-drafts";
import { useMarketplaceAuth } from "@/features/auth/marketplace-session";
import { projectCategories } from "./project-categories";
import { stages } from "./editor-fields";
import { WizardField, MoreDetails, ProjectAreaField } from "./wizard-fields";
import { ConfigurationCards } from "./wizard-configurations";
import {
  CertificateUpload,
  ProjectMedia,
  type Assets,
  type AssetDraft,
} from "./wizard-media";
import { ProjectReview } from "./wizard-review";
import { ProjectDescription } from "./project-description";
import {
  wizardSteps,
  storedSteps,
  resumeStep,
  str,
  basePatch,
  recordPayload,
  configKeys,
  mediaKeys,
  amenityKeys,
  videoKeys,
  configurationErrors,
  validateStep,
  type Data,
  type Errors,
  type Project,
  type RecordDraft,
} from "./wizard-model";
import styles from "./wizard.module.css";

type Mutation = { revision: number; result: Data };
const numeric = new Set([
  "projectArea",
  "openPercent",
  "declaredTowers",
  "declaredUnits",
  "totalFloors",
  "latitude",
  "longitude",
  "startingPrice",
  "maximumPrice",
  "carpetArea",
  "builtUpArea",
  "superBuiltUpArea",
  "plotArea",
  "bedrooms",
  "bathrooms",
  "balconies",
  "sortOrder",
]);
function normalise(row: Data): Data {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      numeric.has(key) && value != null ? Number(value) : key === "projectType" && typeof value === "string" ? propertyTypeLabel(value) : value,
    ]),
  );
}
function hydrate(rows: Data[] = []): RecordDraft[] {
  return rows.map((row) => ({
    ...normalise(row),
    id: str(row.id),
    clientId: str(row.id),
  }));
}

export function ProjectWizard({
  locale,
  initialId,
  onExit,
}: {
  locale: string;
  initialId?: string;
  onExit?: () => void;
}) {
  const auth = useMarketplaceAuth();
  const drafts = useMediaDrafts(),
    { currency } = useLocationCurrency();
  const resetMedia = useRef(drafts.reset);
  resetMedia.current = drafts.reset;
  const [identity, setIdentity] = useState<{ id: string; profile: Profile }>();
  const [project, setProject] = useState<Project>();
  const [values, setValues] = useState<Data>({ priceOnRequest: false });
  const [description, setDescription] = useState("");
  const [descriptionChanged, setDescriptionChanged] = useState(false);
  const [descriptionPending, setDescriptionPending] = useState(false);
  const [configurations, setConfigurations] = useState<RecordDraft[]>([]),
    [media, setMedia] = useState<RecordDraft[]>([]),
    [amenities, setAmenities] = useState<RecordDraft[]>([]),
    [videos, setVideos] = useState<RecordDraft[]>([]);
  const [assets, setAssets] = useState<Assets>({ documents: [], plans: [] }),
    [pending, setPending] = useState<AssetDraft[]>([]);
  const [known, setKnown] = useState<Option[]>([]),
    [types, setTypes] = useState<Option[]>([]),
    [typeQuery, setTypeQuery] = useState(""),
    [typeCursor, setTypeCursor] = useState<string>(),
    [typeNext, setTypeNext] = useState<string | null>(null),
    [typeLoading, setTypeLoading] = useState(false),
    [typeFailed, setTypeFailed] = useState(false),
    [typeAttempt, setTypeAttempt] = useState(0);
  const [step, setStep] = useState(1),
    [savedSteps, setSavedSteps] = useState<number[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false),
    [errors, setErrors] = useState<Errors>({}),
    [error, setError] = useState("");
  const [note, setNote] = useState(""),
    [declaration, setDeclaration] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [conflict, setConflict] = useState(false),
    [attempt, setAttempt] = useState(0);
  const original = useRef<Data>({}),
    current = useRef<Project | undefined>(undefined),
    snapshots = useRef<Record<string, Record<string, string>>>({}),
    lock = useRef(false),
    createKey = useRef(""),
    submitKey = useRef(""),
    container = useRef<HTMLElement>(null),
    ready = useRef(false);
  const dirtySteps = useRef(new Set<number>());
  const existingDescription = useRef(false);
  const loadedAccount = useRef("");
  const storageKey = identity ? `tpp:builder-project:${identity.id}` : "";
  const locked = project
    ? ["SUBMITTED", "UNDER_REVIEW", "SUSPENDED", "ARCHIVED"].includes(
        project.moderation,
      )
    : false;
  const needsReview = project?.moderation === "CHANGES_REQUIRED" || project?.moderation === "REJECTED";
  const company =
    str(identity?.profile.values.brandName) ||
    project?.builder?.brandName ||
    identity?.profile.account.fullName ||
    "Builder account";
  function remember(option: Option) {
    setKnown((old) => [...old.filter((o) => o.id !== option.id), option]);
  }
  function changed() {
    dirtySteps.current.add(step);
    setDirty(true);
    setNote("");
  }
  const formCurrency=str(values.currency)||str(configurations.find(row=>!row.removed && row.priceMode!=="ON_REQUEST" && row.currency)?.currency)||currency;
  function change(key: string, value: unknown) {
    if(key==="currency"){
      const priced=values.startingPrice!=null||values.maximumPrice!=null||configurations.some(row=>!row.removed&&row.startingPrice!=null);
      if(priced&&!window.confirm("Apply "+value+" to all project and configuration prices without converting the amounts?")) return;
      setConfigurations(rows=>rows.map(row=>row.removed||row.priceMode==="ON_REQUEST"?row:{...row,currency:value}));
    }
    changed();
    setErrors((old) => ({ ...old, [key]: "" }));
    if (key === "category") {
      setTypeQuery("");
      setTypeCursor(undefined);
    }
    setValues((old) => {
      const next:Data = { ...old, ...(["startingPrice","maximumPrice"].includes(key)?{currency:formCurrency}:{}), [key]: value };
      const chain = ["countryId", "stateId", "cityId", "localityId"];
      if (chain.includes(key))
        chain.slice(chain.indexOf(key) + 1).forEach((k) => {
          next[k] = null;
        });
      if (key === "category") next.projectType = null;
      return next;
    });
  }
  function recover(data: Data) {
    if (storageKey)
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            requestId: createKey.current,
            id: current.current?.id,
            ...data,
          }),
        );
      } catch {
        /* Server remains the source of truth. */
      }
  }
  function install(row: Project, files: Assets) {
    const normal = normalise(row);
    current.current = row;
    original.current = normal;
    setProject(row);
    setValues(normal);
    setDescription(str(row.aboutHtml || row.shortDescription));
    setDescriptionChanged(false);
    setDescriptionPending(false);
    existingDescription.current = true;
    const configs = hydrate(row.configurations),
      images = hydrate(row.media),
      amenityRows = hydrate(row.amenities),
      videoRows = hydrate(row.videos);
    setConfigurations(configs);
    setMedia(images);
    setAmenities(amenityRows);
    setVideos(videoRows);
    setAssets(files);
    setPending([]);
    snapshots.current = {};
    for (const [kind, list, keys] of [
      ["configurations", configs, configKeys],
      ["media", images, mediaKeys],
      ["amenities", amenityRows, amenityKeys],
      ["videos", videoRows, videoKeys],
    ] as const)
      snapshots.current[kind] = Object.fromEntries(
        list.map((r) => [
          r.clientId,
          JSON.stringify(recordPayload(r, keys as string[])),
        ]),
      );
    const options = [
      row.country,
      row.state,
      row.city,
      row.locality,
      row.areaUnit,
      ...row.configurations.flatMap((r) => [r.category, r.type, r.areaUnit]),
      ...row.amenities.map((r) => r.master),
    ].filter(Boolean) as Option[];
    setKnown((old) => [
      ...new Map([...old, ...options].map((o) => [o.id, o])).values(),
    ]);
    let restored = resumeStep(row.step),
      complete: number[] = [];
    for (let s = 1; s < restored; s++) {
      if (
        Object.keys(
          validateStep(
            s,
            normal,
            str(row.aboutHtml || row.shortDescription),
            configs,
            images,
          ),
        ).length
      ) {
        restored = s;
        break;
      }
      complete = [...complete, s];
    }
    setStep(restored);
    setSavedSteps(complete);
    dirtySteps.current.clear();
    setDirty(false);
    setConflict(false);
    setSubmitted(
      row.moderation === "SUBMITTED" || row.moderation === "UNDER_REVIEW",
    );
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    ready.current = false;
    setError("");
    Promise.all([
      apiRequest<{ id: string }>("/account/profile", {
        signal: controller.signal,
      }),
      apiRequest<Profile>("/profiles/me", { signal: controller.signal }),
    ])
      .then(async ([account, profile]) => {
        if (profile.role !== "BUILDER")
          throw Error("A Builder account is required to post a project.");
        if (loadedAccount.current && loadedAccount.current !== account.id) {
          current.current = undefined;
          original.current = {};
          snapshots.current = {};
          dirtySteps.current.clear();
          resetMedia.current();
          existingDescription.current = false;
          setProject(undefined);
          setValues({ priceOnRequest: false });
          setDescription("");
          setDescriptionChanged(false);
          setDescriptionPending(false);
          setConfigurations([]);
          setMedia([]);
          setAmenities([]);
          setVideos([]);
          setPending([]);
          setAssets({ documents: [], plans: [] });
          setStep(1);
          setSavedSteps([]);
          setDirty(false);
          setSubmitted(false);
          setDeclaration(false);
          submitKey.current = "";
        }
        loadedAccount.current = account.id;
        setIdentity({ id: account.id, profile });
        const key = `tpp:builder-project:${account.id}`;
        let recovery: Data = {};
        try {
          recovery = JSON.parse(sessionStorage.getItem(key) || "{}");
        } catch {
          /* Ignore an unavailable recovery key. */
        }
        createKey.current = /^[\da-f-]{36}$/i.test(str(recovery.requestId))
          ? str(recovery.requestId)
          : requestId();
        const id = initialId || str(recovery.id);
        if (id) {
          const [row, files] = await Promise.all([
            apiRequest<Project>("/builder-projects/" + encodeURIComponent(id), {
              signal: controller.signal,
            }),
            apiRequest<Assets>(
              "/projects/" + encodeURIComponent(id) + "/assets",
              { signal: controller.signal },
            ),
          ]);
          if (!controller.signal.aborted) install(row, files);
        }
        if (!controller.signal.aborted) ready.current = true;
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setError(
            failure instanceof Error
              ? failure.message
              : "Could not load the project.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [initialId, attempt, auth?.session]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    const nav = container.current?.querySelector<HTMLElement>(
      'nav[aria-label="Project form steps"]',
    );
    const active = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (nav && active)
      nav.scrollLeft = Math.max(
        0,
        active.offsetLeft -
          nav.offsetLeft -
          (nav.clientWidth - active.offsetWidth) / 2,
      );
  }, [step, loading]);
  useEffect(() => {
    const control = new AbortController();
    setTypeLoading(true);
    setTypeFailed(false);
    const category = str(values.category),
      code =
        category === "Residential"
          ? "RESIDENTIAL"
          : category === "Plotted development"
            ? "LAND"
            : ["Commercial", "Retail", "Industrial", "Hospitality"].includes(
                  category,
                )
              ? "COMMERCIAL"
              : "";
    const timer = setTimeout(
      async () => {
        try {
          const cats = await apiRequest<{ items: Option[] }>(
            "/profiles/masters?kind=PROPERTY_CATEGORY",
            { signal: control.signal },
          );
          const matches = code
            ? cats.items.filter(
                (o) =>
                  o.code === code ||
                  (code === "LAND" && /plot|land/i.test(o.name)),
              )
            : cats.items;
          const parentIds = matches.map((o) => o.id).join(",");
          const query = new URLSearchParams({
            kind: "PROPERTY_TYPE",
            ...(parentIds ? { parentIds } : {}),
            ...(typeQuery ? { q: typeQuery } : {}),
            ...(typeCursor ? { cursor: typeCursor } : {}),
          });
          const page = await apiRequest<{
            items: Option[];
            next: string | null;
          }>("/profiles/masters?" + query, { signal: control.signal });
          if (!control.signal.aborted) {
            setTypes(old => [...new Map((typeCursor ? [...old,...page.items] : page.items)
              .map(option=>({...option,name:propertyTypeLabel(option.name)})).map(option=>[option.name,option])).values()]);
            setTypeNext(page.next);
          }
        } catch {
          if (!control.signal.aborted) setTypeFailed(true);
        } finally {
          if (!control.signal.aborted) setTypeLoading(false);
        }
      },
      typeQuery ? 180 : 0,
    );
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [values.category, typeQuery, typeCursor, typeAttempt]);
  function focusErrors(next: Errors) {
    setErrors(next);
    requestAnimationFrame(() => {
      const target = container.current?.querySelector<HTMLElement>(
        `[data-field="${Object.keys(next)[0]}"]`,
      );
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      (
        target?.querySelector<HTMLElement>(
          'input:not([type="hidden"]),textarea,select,button,[contenteditable="true"]',
        ) || target
      )?.focus({ preventScroll: true });
    });
  }
  function validate(s: number) {
    const next = validateStep(s, values, description, configurations, media);
    if(s===3 && configurations.some(row=>!row.removed&&row.priceMode!=="ON_REQUEST"&&row.currency&&row.currency!==formCurrency))
      next.configurations="Choose one currency for the project and all priced configurations.";
    if (s === 4 && amenities.some((r) => !r.removed && !r.status))
      next.amenities = "Choose the status of each selected amenity.";
    if (s === 4 && videos.some((r) => !r.removed && (!r.title || !r.url)))
      next.videos =
        "Complete the video title and link/upload, or remove the video.";
    if (
      s === 4 &&
      pending.some(
        (r) => r.metadata.category === "Price list" && !r.metadata.documentDate,
      )
    )
      next.documents = "Choose a date for the price list.";
    return next;
  }
  async function run(action: () => Promise<void>) {
    if (lock.current || locked || !ready.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await action();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save this project. Your entered information is still here.",
      );
      if (failure instanceof ApiClientError) {
        const mapped = Object.fromEntries(
          Object.entries(failure.fieldErrors).map(([key, value]) => [
            key.replace(/^fields\./, ""),
            value,
          ]),
        );
        if (Object.keys(mapped).length) focusErrors(mapped);
        if (failure.status === 409) setConflict(true);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function revision(next: number) {
    if (current.current) {
      current.current = { ...current.current, revision: next };
      setProject(current.current);
    }
  }
  async function ensureDraft() {
    if (current.current) return current.current;
    if (!str(values.name).trim()) {
      focusErrors({ name: "Enter a project name to create a draft." });
      throw Error("Enter a project name to save your draft.");
    }
    recover({});
    const row = await apiRequest<Project>("/builder-projects", {
      method: "POST",
      body: { name: values.name, requestId: createKey.current },
    });
    current.current = row;
    setProject(row);
    original.current = normalise(row);
    recover({ id: row.id });
    return row;
  }
  async function syncRecords(
    kind: string,
    records: RecordDraft[],
    keys: string[],
    update: (records: RecordDraft[]) => void,
  ) {
    const p = current.current!;
    let next = [...records];
    snapshots.current[kind] ??= {};
    for (const row of records) {
      if (row.removed && !row.id) continue;
      const fields = recordPayload(row, keys),
        snapshot = JSON.stringify(fields);
      if (!row.removed && snapshots.current[kind][row.clientId] === snapshot)
        continue;
      if (
        kind === "configurations" &&
        !row.removed &&
        Object.keys(configurationErrors(row)).length
      )
        throw Error(
          "Complete each configuration before saving it. Your changes are retained here.",
        );
      if (kind === "amenities" && !row.removed && !row.status)
        throw Error("Choose a status for every selected amenity.");
      if (row.removed) {
        const result = await apiRequest<Mutation>(
          `/builder-projects/${p.id}/sections/${kind}/${row.id}?revision=${current.current!.revision}`,
          { method: "DELETE" },
        );
        revision(result.revision);
        next = next.filter((r) => r.clientId !== row.clientId);
        delete snapshots.current[kind][row.clientId];
        update(next);
        continue;
      }
      await drafts.save(fields, async (resolved) => {
        const result = await apiRequest<Mutation>(
          `/builder-projects/${p.id}/sections/${kind}`,
          {
            method: "POST",
            body: {
              revision: current.current!.revision,
              id: row.id,
              fields: resolved,
            },
          },
        );
        revision(result.revision);
        const saved = {
          ...row,
          ...normalise(result.result),
          clientId: row.clientId,
          id: str(result.result.id),
        };
        next = next.map((r) => (r.clientId === row.clientId ? saved : r));
        snapshots.current[kind][row.clientId] = JSON.stringify(
          recordPayload(saved, keys),
        );
        update(next);
      });
    }
  }
  function removeAsset(kind: AssetDraft["kind"], row: Data) {
    void run(async () => {
      const project = current.current;
      if (!project) return;
      const result = await apiRequest<Mutation>(
        '/projects/' + project.id + '/assets/' + kind + '/' + encodeURIComponent(str(row.id)) + '?revision=' + project.revision,
        { method: "DELETE" },
      );
      revision(result.revision);
      setAssets(old => ({...old, [kind]: old[kind].filter(item => item.id !== row.id)}));
      setNote("File removed");
    });
  }
  async function saveFiles(regulatory: boolean) {
    for (const asset of pending.filter(
      (r) =>
        !r.savedId &&
        (r.metadata.category === "RERA certificate") === regulatory,
    )) {
      const form = new FormData();
      form.set("revision", String(current.current!.revision));
      form.set("metadata", JSON.stringify(asset.metadata));
      for (const key of ["file", "image", "pdf"] as const)
        if (asset[key]) form.set(key, asset[key]!);
      const result = await apiRequest<Mutation>(
        `/projects/${current.current!.id}/assets/${asset.kind}`,
        { method: "POST", body: form },
      );
      revision(result.revision);
      setPending((old) => old.filter((r) => r.clientId !== asset.clientId));
    }
    const files = await apiRequest<Assets>(
      `/projects/${current.current!.id}/assets`,
    );
    setAssets(files);
  }
  async function save(s: number, next: number) {
    if (descriptionPending)
      throw Error(
        "Apply or cancel your description changes before saving or switching steps.",
      );
    await ensureDraft();
    const fields = basePatch(
      s,
      values,
      original.current,
      description,
      descriptionChanged,
    );
    if (Object.keys(fields).length) {
      const result = await apiRequest<Mutation>(
        `/builder-projects/${current.current!.id}`,
        {
          method: "PATCH",
          body: { revision: current.current!.revision, fields },
        },
      );
      revision(result.revision);
      original.current = { ...original.current, ...fields };
      if (s === 1 && descriptionChanged) setDescriptionChanged(false);
    }
    if (s === 2) await saveFiles(true);
    if (s === 3)
      await syncRecords(
        "configurations",
        configurations,
        configKeys,
        setConfigurations,
      );
    if (s === 4) {
      await syncRecords("media", media, mediaKeys, setMedia);
      await syncRecords("amenities", amenities, amenityKeys, setAmenities);
      await syncRecords("videos", videos, videoKeys, setVideos);
      await saveFiles(false);
    }
    const result = await apiRequest<Mutation>(
      `/builder-projects/${current.current!.id}`,
      {
        method: "PATCH",
        body: {
          revision: current.current!.revision,
          fields: { step: storedSteps[next - 1] },
        },
      },
    );
    revision(result.revision);
    recover({ id: current.current!.id, step: next });
    dirtySteps.current.delete(s);
    setDirty(dirtySteps.current.size > 0);
    setNote(
      dirtySteps.current.size
        ? "This step saved · other changes unsaved"
        : "Draft saved",
    );
    if (!Object.keys(validate(s)).length)
      setSavedSteps((old) => [...new Set([...old, s])]);
  }
  async function forward() {
    const next = validate(step);
    if (Object.keys(next).length) {
      focusErrors(next);
      return;
    }
    await save(step, Math.min(5, step + 1));
    if (step === 4) {
      await saveOtherSteps(true);
      await save(5, 5);
    }
    setStep(Math.min(5, step + 1));
    setErrors({});
    moveToHeading();
  }
  async function saveOtherSteps(validateRequired = false) {
    for (const s of [...dirtySteps.current].sort((a, b) => a - b)) {
      if (validateRequired) {
        const next = validate(s);
        if (Object.keys(next).length) {
          edit(s);
          focusErrors(next);
          throw Error(
            "Complete the highlighted section before reviewing this project.",
          );
        }
      }
      await save(s, s);
    }
  }
  function moveToHeading() {
    requestAnimationFrame(() => {
      const heading = container.current?.querySelector<HTMLElement>("h1");
      heading?.scrollIntoView({ block: "start" });
      heading?.focus({ preventScroll: true });
    });
  }
  function edit(s: number) {
    setStep(s);
    setErrors({});
    moveToHeading();
  }
  function startNew() {
    if (
      busy ||
      (dirty &&
        !window.confirm(
          "Start another project? Save your current changes first if you want to keep them.",
        ))
    )
      return;
    resetDraft();
  }
  function resetDraft() {
    current.current = undefined;
    original.current = {};
    snapshots.current = {};
    createKey.current = requestId();
    submitKey.current = "";
    existingDescription.current = false;
    dirtySteps.current.clear();
    drafts.reset();
    setProject(undefined);
    setValues({ priceOnRequest: false });
    setDescription("");
    setDescriptionChanged(false);
    setDescriptionPending(false);
    setConfigurations([]);
    setMedia([]);
    setAmenities([]);
    setVideos([]);
    setPending([]);
    setAssets({ documents: [], plans: [] });
    setSavedSteps([]);
    setStep(1);
    setErrors({});
    setError("");
    setNote("");
    setDirty(false);
    setSubmitted(false);
    setDeclaration(false);
    setConflict(false);
    recover({ id: undefined, step: 1 });
    moveToHeading();
  }
  function removeSavedDraft() {
    const saved = current.current;
    if (!saved || saved.moderation !== "DRAFT" ||
        !window.confirm("Move this saved draft to Archived? You can restore it from your dashboard.")) return;
    void run(async () => {
      await apiRequest('/builder-projects/' + saved.id + '/review', {
        method: "POST", body: {revision: saved.revision, status: "ARCHIVED"},
      });
      resetDraft();
      setNote("Draft moved to Archived");
      onExit?.();
    });
  }
  async function submit() {
    for (let s = 1; s <= 5; s++) {
      const next = validate(s);
      if (Object.keys(next).length) {
        edit(s);
        focusErrors(next);
        return;
      }
    }
    if (!declaration) {
      focusErrors({
        declaration:
          "Confirm your authority and the accuracy of these details.",
      });
      return;
    }
    await saveOtherSteps(true);
    await save(5, 5);
    submitKey.current ||= requestId();
    try {
      await apiRequest<Mutation>(
        `/builder-projects/${current.current!.id}/review`,
        {
          method: "POST",
          body: {
            revision: current.current!.revision,
            status: needsReview ? "PENDING_REVIEW" : "PUBLISHED",
            wizardSubmission: true,
            declaration: true,
            submissionId: submitKey.current,
          },
        },
      );
    } catch (failure) {
      // A lost response is not proof that submission failed. Recover the
      // server-confirmed state before permitting another mutation.
      const recovered = await apiRequest<Project>(
        `/builder-projects/${current.current!.id}`,
      ).catch(() => null);
      if (
        !recovered ||
        (needsReview ? !["SUBMITTED", "UNDER_REVIEW"].includes(recovered.moderation) : recovered.publication !== "PUBLISHED")
      )
        throw failure;
    }
    const row = await apiRequest<Project>(
      `/builder-projects/${current.current!.id}`,
    );
    current.current = row;
    setProject(row);
    setSubmitted(
      row.publication === "PUBLISHED" || row.moderation === "SUBMITTED" || row.moderation === "UNDER_REVIEW",
    );
    setDirty(false);
    recover({ id: row.id, step: 5 });
  }
  if (loading)
    return (
      <section className={styles.wizard}>
        <LoadingRows label="Opening builder project" count={4} />
      </section>
    );
  if (!identity || !ready.current)
    return (
      <section className={styles.wizard}>
        <p role="alert">{error || "A Builder account is required."}</p>
        <Button type="button" onClick={() => setAttempt((n) => n + 1)}>
          Retry
        </Button>
        <Link href={`${localePrefix(locale)}/dashboard?view=profile`}>
          Open account profile
        </Link>
      </section>
    );
  if (submitted && project)
    return (
      <section className={styles.wizard}>
        <div className={styles.success} role="status">
          <Check size={36} />
          <h1>{project.publication === "PUBLISHED" ? "Project posted" : "Project submitted for review"}</h1>
          <p>{project.name}</p>
          <p>
            Status: <strong>{project.publication === "PUBLISHED" ? "Published" : project.moderation.replaceAll("_", " ")}</strong>
          </p>
          <p>Reference: {str(project.reference) || project.id}</p>
          <p>
            {project.publication === "PUBLISHED" ? "Your project is listed in Builder projects." : "Your project is awaiting review."}
          </p>
          <div className={styles.inline}>
            <Link
              className="market-button"
              href={`${localePrefix(locale)}/dashboard?view=builderProjects&project=${project.id}`}
            >
              View project
            </Link>
            <Link
              className="market-text-link"
              href={`${localePrefix(locale)}/dashboard?view=builderProjects`}
            >
              My projects
            </Link>
            <Button type="button" onClick={startNew}>
              Post another project
            </Button>
          </div>
        </div>
      </section>
    );
  const props = { values:{...values,currency:formCurrency}, change, errors, known, remember };
  return (
    <section className={styles.wizard} ref={container} aria-busy={busy}>
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>Builder project</span>
          <h1 tabIndex={-1}>Post a Builder Project</h1>
          <p>
            Add project details, pricing and photos, then preview and post your project.
          </p>
        </div>
        {onExit && (
          <Button
            type="button"
            onClick={() => {
              if (locked) onExit();
              else
                void run(async () => {
                  if (dirty) await saveOtherSteps();
                  onExit();
                });
            }}
            disabled={busy}
          >
            My projects
          </Button>
        )}
      </header>
      <div className={styles.identity}>
        <Building2 size={18} />
        <strong>{company}</strong>
        <small>Linked to your Builder account</small>
        <span role="status">
          {busy
            ? "Saving…"
            : note ||
              (dirty
                ? "Unsaved changes"
                : project
                  ? "Saved draft"
                  : "New project")}
        </span>
      </div>
      {!str(identity.profile.values.companyReference).trim() && (
        <p className={styles.notice}>
          Add your company registration in the Builder profile before submitting
          a project.{" "}
          <Link href={`${localePrefix(locale)}/dashboard?view=profile`}>
            Open Builder profile
          </Link>
        </p>
      )}
      {project && (!initialId || project.moderation === "DRAFT") && (
        <div className={styles.resume}>
          <small>Saved project</small>
          {project.moderation === "DRAFT" && <Button type="button" color="error" disabled={busy} onClick={removeSavedDraft}>Remove saved draft</Button>}
          <Button type="button" disabled={busy} onClick={startNew}>
            Start another project
          </Button>
        </div>
      )}
      <nav className={styles.stepper} aria-label="Project form steps">
        {wizardSteps.map((title, i) => {
          const done =
            i < 4 &&
            savedSteps.includes(i + 1) &&
            !Object.keys(validate(i + 1)).length;
          const reachable =
            i + 1 <= step ||
            Array.from({ length: i }, (_, n) => n + 1).every(
              (s) => savedSteps.includes(s) && !Object.keys(validate(s)).length,
            );
          return (
            <button
              key={title}
              type="button"
              aria-current={step === i + 1 ? "step" : undefined}
              disabled={busy || !reachable}
              onClick={() =>
                void run(async () => {
                  if (i + 1 > step) {
                    const next = validate(step);
                    if (Object.keys(next).length) {
                      focusErrors(next);
                      return;
                    }
                  }
                  await save(step, i + 1);
                  if (i === 4) {
                    await saveOtherSteps(true);
                    await save(5, 5);
                  }
                  edit(i + 1);
                })
              }
            >
              <span>{done ? <Check size={15} /> : i + 1}</span>
              <strong>{title}</strong>
            </button>
          );
        })}
      </nav>
      <p className={styles.stepLabel}>
        Step {step} of 5 · {wizardSteps[step - 1]}
      </p>
      {locked && (
        <p className={styles.notice}>
          This project is{" "}
          {project?.moderation.replaceAll("_", " ").toLowerCase()}. Editing is
          restricted by the review workflow.
        </p>
      )}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void run(step === 5 ? submit : forward);
        }}
      >
        <fieldset disabled={busy || locked} className={styles.formBody}>
          {step === 1 && (
            <>
              <h2>Project details</h2>
              <div className={styles.grid}>
                <WizardField
                  {...props}
                  name="name"
                  label="Project name"
                  required
                  placeholder="e.g. Green Heights"
                />
                <WizardField
                  {...props}
                  name="category"
                  label="Project category"
                  required
                  options={projectCategories}
                />
                <div className={styles.field} data-field="projectType">
                  <label>Project type * <FieldHelp label="Project type">Choose the property type offered by this development. Add unit configurations separately where applicable.</FieldHelp></label>
                  <SearchDropdown
                    label="Project type"
                    value={str(values.projectType)}
                    options={types.map((t) => ({
                      value: t.name,
                      label: t.name,
                    }))}
                    query={typeQuery}
                    onQueryChange={(q) => {
                      setTypeQuery(q);
                      setTypeCursor(undefined);
                    }}
                    onChange={(value) => change("projectType", value)}
                    freeText
                    loading={typeLoading}
                    failed={typeFailed}
                    onRetry={() => setTypeAttempt((n) => n + 1)}
                    hasMore={!!typeNext}
                    onLoadMore={() => {
                      if (!typeLoading && typeNext) setTypeCursor(typeNext);
                    }}
                    invalid={!!errors.projectType}
                  />
                  {errors.projectType && (
                    <small className={styles.error} role="alert">
                      {errors.projectType}
                    </small>
                  )}
                </div>
              </div>
              <ProjectDescription
                key={project?.id || "new"}
                existing={existingDescription.current}
                value={description}
                error={errors.description}
                onPending={(pending) => {
                  setDescriptionPending(pending);
                  if (pending) changed();
                }}
                onChange={(value) => {
                  if (value !== description) {
                    setDescription(value);
                    setDescriptionChanged(true);
                    changed();
                  }
                }}
              />
              <ProjectLocation values={values} errors={errors} known={known} remember={remember} change={change}
                apply={patch => {setValues(old => ({...old,...patch}));setErrors(old=>Object.fromEntries(Object.entries(old).filter(([key])=>!(key in patch))));changed();}}/>
            </>
          )}
          {step === 2 && (
            <>
              <h2>Registration & timeline</h2>
              <p className={styles.hint}>
                Use this project’s RERA number. Company registration is managed
                separately in your Builder profile.
              </p>
              <div className={styles.grid}>
                <WizardField
                  {...props}
                  name="registrationNumber"
                  label="RERA Project Registration number"
                  required
                  placeholder="Enter the project registration number"
                  help="The registration number issued for this development, not your company or agent registration."
                />
                <WizardField
                  {...props}
                  name="authority"
                  label="Regulatory authority"
                  required
                  placeholder="e.g. Haryana RERA"
                />
              </div>
              <ReraLookup number={str(values.registrationNumber)} name={str(values.name)} kind="project" state={known.find(option=>option.id===values.stateId)?.name}/>
              <CertificateUpload
                removeAsset={removeAsset}
                assets={assets}
                pending={pending}
                update={(r) => {
                  setPending(r);
                  changed();
                }}
                busy={busy}
              />
              <div className={styles.grid}>
                <WizardField
                  {...props}
                  name="constructionStatus"
                  label="Construction stage"
                  required
                  options={stages}
                />
                <WizardField
                  {...props}
                  name={
                    values.constructionStatus === "COMPLETED"
                      ? "completed"
                      : "possession"
                  }
                  label={
                    values.constructionStatus === "COMPLETED"
                      ? "Actual completion date"
                      : "Expected possession date"
                  }
                  required
                  type="date"
                />
              </div>
              <MoreDetails>
                <ProjectAreaField {...props}/>
                <WizardField
                  {...props}
                  name="declaredTowers"
                  label="Total towers"
                  type="number"
                  placeholder="e.g. 3"
                />
                <WizardField
                  {...props}
                  name="totalFloors"
                  label="Total floors"
                  type="number"
                  placeholder="e.g. 15"
                />
                <WizardField
                  {...props}
                  name="declaredUnits"
                  label="Total planned units"
                  type="number"
                  placeholder="e.g. 120"
                />
                <WizardField
                  {...props}
                  name="openPercent"
                  label="Open space (%)"
                  type="number"
                  placeholder="e.g. 60"
                />
                <WizardField
                  {...props}
                  name="launch"
                  label="Launch date"
                  type="date"
                />
              </MoreDetails>
            </>
          )}
          {step === 3 && (
            <>
              <ConfigurationCards
                rows={configurations}
                update={(rows) => {
                  setConfigurations(rows);
                  changed();
                }}
                known={known}
                remember={remember}
                showErrors={!!errors.configurations}
                currency={formCurrency} onCurrencyChange={next=>change("currency",next)}
              />
              {errors.configurations && (
                <p className={styles.error} role="alert">
                  {errors.configurations}
                </p>
              )}
              <section className={styles.card}>
                <h2>Project-level pricing</h2>
                <label className={styles.checkbox}>
                  <MaterialInput
                    type="checkbox"
                    checked={values.priceOnRequest === true}
                    onChange={(e) => change("priceOnRequest", e.target.checked)}
                  />
                  Price on request
                </label>
                {!values.priceOnRequest && (
                  <>
                    <div className={styles.grid}>
                      <WizardField
                        {...props}
                        name="startingPrice"
                        label="Starting price"
                        required
                        type="number"
                        placeholder="e.g. 75 Lakh"
                      />
                      <WizardField
                        {...props}
                        name="maximumPrice"
                        label="Maximum price"
                        type="number"
                        placeholder="e.g. 1.2 Cr"
                      />
                    </div>
                  </>
                )}
              </section>
            </>
          )}
          {step === 4 && (
            <>
              <ProjectMedia
                removeAsset={removeAsset}
                media={media}
                setMedia={(r) => {
                  setMedia(r);
                  changed();
                }}
                amenities={amenities}
                setAmenities={(r) => {
                  setAmenities(r);
                  changed();
                }}
                videos={videos}
                setVideos={(r) => {
                  setVideos(r);
                  changed();
                }}
                drafts={drafts}
                assets={assets}
                pending={pending}
                setPending={(r) => {
                  setPending(r);
                  changed();
                }}
                errors={errors}
                known={known}
                remember={remember}
                busy={busy}
              />
              {errors.videos && (
                <p className={styles.error} role="alert">
                  {errors.videos}
                </p>
              )}
              {errors.documents && (
                <p className={styles.error} role="alert">
                  {errors.documents}
                </p>
              )}
            </>
          )}
          {step === 5 && (
            <>
              <h2>Review your project</h2>
              <ProjectReview
                values={values}
                description={description}
                configurations={configurations}
                media={media}
                amenities={amenities}
                videos={videos}
                assets={assets}
                company={company}
                known={known}
                edit={edit}
                change={change}
                errors={errors}
                busy={busy}
              />
              <div data-field="declaration">
                <label className={styles.checkbox}>
                  <MaterialInput
                    type="checkbox"
                    checked={declaration}
                    onChange={(e) => setDeclaration(e.target.checked)}
                  />
                  I confirm that these details are accurate and I am authorised
                  to list this project.
                </label>
                {errors.declaration && (
                  <small className={styles.error} role="alert">
                    {errors.declaration}
                  </small>
                )}
              </div>
              {identity.profile.verification !== "VERIFIED" && (
                <p className={styles.notice}>
                  Your Builder profile requires independent admin verification
                  before project submission.{" "}
                  <Link href={`${localePrefix(locale)}/dashboard?view=profile`}>
                    Complete your profile
                  </Link>
                </p>
              )}
            </>
          )}
        </fieldset>
        {error && (
          <div className={styles.errorBox} role="alert">
            <strong>Could not save</strong>
            <p>{error}</p>
            {conflict && (
              <Button
                type="button"
                onClick={() => {
                  if (
                    !dirty ||
                    window.confirm(
                      "Reload the latest server version? Unsaved changes in this form will be discarded.",
                    )
                  )
                    setAttempt((n) => n + 1);
                }}
              >
                Reload latest project
              </Button>
            )}
            <p>
              Your entered information remains in this form. Review the message
              and retry.
            </p>
          </div>
        )}
        {drafts.progress && (
          <div className={styles.progress} role="status">
            {drafts.progress.phase} {drafts.progress.finished} /{" "}
            {drafts.progress.total}
            <progress value={drafts.progress.percent} max={100} />
            {drafts.progress.percent}%
          </div>
        )}
        <footer className={styles.footer}>
          <Button
            type="button"
            disabled={busy || step === 1}
            startIcon={<ArrowLeft size={16} />}
            onClick={() => edit(step - 1)}
          >
            Back
          </Button>
          <div className={styles.footerActions}>
            <Button
              type="button"
              variant="outlined"
              disabled={busy || locked}
              startIcon={<Save size={16} />}
              onClick={() => void run(() => save(step, step))}
            >
              Save draft
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={busy || locked}
              startIcon={
                busy ? (
                  <LoaderCircle className={styles.spin} size={16} />
                ) : step === 5 ? (
                  <Send size={16} />
                ) : undefined
              }
              endIcon={step < 5 && !busy ? <ArrowRight size={16} /> : undefined}
            >
              {busy
                ? drafts.progress
                  ? "Uploading…"
                  : "Saving…"
                : step === 5
                  ? (needsReview ? "Resubmit for review" : "Post project")
                  : "Save and continue"}
            </Button>
          </div>
        </footer>
      </form>
    </section>
  );
}
