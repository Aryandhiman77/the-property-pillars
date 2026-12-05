// Project-only mappings. Individual-property payloads never pass through here.
export type Data = Record<string, unknown>;
export type Errors = Record<string, string>;
export type RecordDraft = Data & {
  clientId: string;
  id?: string;
  removed?: boolean;
};
export type Project = Data & {
  id: string;
  revision: number;
  name: string;
  step: number;
  slug: string;
  moderation: string;
  publication: string;
  configurations: Data[];
  media: Data[];
  amenities: Data[];
  videos: Data[];
  builder?: { brandName?: string; profile: { verification: string } };
  completion: { percentage: number; missingSections: string[] };
};
export const wizardSteps = [
  "Project details",
  "Registration & timeline",
  "Configurations & pricing",
  "Photos & amenities",
  "Review & submit",
];
export const storedSteps = [1, 3, 7, 11, 20];
export const str = (v: unknown) => (v == null ? "" : String(v));
export const numberValue = (v: unknown) =>
  v === "" || v == null ? null : Number(v);
export const plainText = (v: unknown) =>
  str(v)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const areaKeys = [
  "carpetArea",
  "builtUpArea",
  "superBuiltUpArea",
  "plotArea",
];
export const configKeys = [
  "name",
  "categoryId",
  "typeId",
  "areaUnitId",
  ...areaKeys,
  "bedrooms",
  "bathrooms",
  "balconies",
  "fitOut",
  "priceMode",
  "currency",
  "startingPrice",
  "maximumPrice",
  "declaredUnits",
  "description",
  "sortOrder",
  "active",
];
export const mediaKeys = [
  "url",
  "category",
  "classification",
  "caption",
  "alt",
  "sortOrder",
];
export const amenityKeys = ["masterId", "status"];
export const videoKeys = [
  "title",
  "kind",
  "url",
  "thumbnail",
  "caption",
  "sortOrder",
];
const baseKeys: Record<number, string[]> = {
  1: [
    "name",
    "legalName",
    "category",
    "projectType",
    "countryId",
    "stateId",
    "cityId",
    "localityId",
    "address",
    "postalCode",
    "latitude",
    "longitude",
    "precision",
  ],
  2: [
    "registrationNumber",
    "authority",
    "verificationUrl",
    "constructionStatus",
    "possession",
    "completed",
    "projectArea",
    "areaUnitId",
    "declaredTowers",
    "totalFloors",
    "declaredUnits",
    "openPercent",
    "launch",
  ],
  3: ["priceOnRequest", "currency", "startingPrice", "maximumPrice"],
  5: ["contactMethod"],
};
export function resumeStep(step: number) {
  if (step <= 2) return 1;
  if (step <= 6) return 2;
  if (step <= 10) return 3;
  if (step <= 17) return 4;
  return 5;
}
export function basePatch(
  step: number,
  values: Data,
  original: Data,
  description: string,
  descriptionChanged: boolean,
): Data {
  const patch: Data = {};
  for (const key of baseKeys[step] ?? []) {
    // New drafts do not populate every server default. An absent field is not
    // an instruction to clear a default or an advanced value.
    if (!Object.hasOwn(values, key)) continue;
    if (
      JSON.stringify(values[key] ?? null) !==
      JSON.stringify(original[key] ?? null)
    )
      patch[key] =
        values[key] === "" || values[key] === undefined ? null : values[key];
  }
  if (step === 1 && descriptionChanged) {
    patch.aboutHtml = description;
    patch.shortDescription = plainText(description).slice(0, 3000);
  }
  if (step === 2 && str(values.registrationNumber).trim())
    patch.regulatoryApplicable = true;
  if (step === 3 && values.priceOnRequest === true) {
    patch.startingPrice = null;
    patch.maximumPrice = null;
  }
  return patch;
}
export function recordPayload(row: Data, keys: string[]): Data {
  const data = Object.fromEntries(
    keys
      .filter((k) => row[k] !== undefined)
      .map((k) => [k, row[k] === "" ? null : row[k]]),
  );
  if (keys === configKeys) {
    if (data.priceMode === "ON_REQUEST") {
      data.startingPrice = null;
      data.maximumPrice = null;
      data.currency = null;
    }
    if (data.priceMode === "EXACT") data.maximumPrice = null;
  }
  return data;
}
export function configurationErrors(row: Data): Errors {
  const errors: Errors = {};
  for (const [key, label] of Object.entries({
    name: "configuration name",
    categoryId: "property category",
    typeId: "property type",
    areaUnitId: "area unit",
    priceMode: "price display type",
  }))
    if (!str(row[key]).trim()) errors[key] = `Choose or enter the ${label}.`;
  const category = row.category as Data | undefined,
    type = row.type as Data | undefined;
  const plotted = /plot|land/i.test(
    str(category?.code) + " " + str(type?.name) + " " + str(type?.code),
  );
  if (
    !(plotted
      ? Number(row.plotArea) > 0
      : areaKeys
          .filter((k) => k !== "plotArea")
          .some((k) => Number(row[k]) > 0))
  )
    errors.area = plotted
      ? "Enter a positive plot area."
      : "Enter a positive measured area.";
  if (row.priceMode !== "ON_REQUEST") {
    if (!str(row.currency)) errors.currency = "Choose a currency.";
    if (!(Number(row.startingPrice) > 0))
      errors.startingPrice = "Enter a price greater than zero.";
    if (
      row.priceMode === "RANGE" &&
      (!(Number(row.maximumPrice) > 0) ||
        Number(row.maximumPrice) < Number(row.startingPrice))
    )
      errors.maximumPrice = "Maximum price must be at least the minimum price.";
  }
  return errors;
}
export function validateStep(
  step: number,
  values: Data,
  description: string,
  configurations: RecordDraft[],
  media: RecordDraft[],
): Errors {
  const errors: Errors = {};
  const required: Record<number, Record<string, string>> = {
    1: {
      name: "project name",
      category: "project category",
      projectType: "project type",
      countryId: "country",
      stateId: "state or region",
      cityId: "city",
    },
    2: {
      registrationNumber: "RERA Project Registration number",
      authority: "regulatory authority",
      constructionStatus: "construction stage",
    },
    5: { contactMethod: "enquiry preference" },
  };
  for (const [key, label] of Object.entries(required[step] ?? {}))
    if (!str(values[key]).trim()) errors[key] = `Enter or choose the ${label}.`;
  if (step === 1 && !plainText(description))
    errors.description = "Describe this project.";
  if (step === 2) {
    const date =
      values.constructionStatus === "COMPLETED" ? "completed" : "possession";
    if (!values[date])
      errors[date] =
        "Enter the possession or completion date for this construction stage.";
    if (
      values.launch &&
      values.possession &&
      str(values.launch) > str(values.possession)
    )
      errors.possession = "Possession cannot precede launch.";
    if (
      values.projectArea != null &&
      Number(values.projectArea) > 0 &&
      !values.areaUnitId
    )
      errors.areaUnitId = "Choose the project area unit.";
    if (
      values.openPercent != null &&
      (Number(values.openPercent) < 0 || Number(values.openPercent) > 100)
    )
      errors.openPercent = "Enter a percentage from 0 to 100.";
  }
  if (step === 3) {
    const active = configurations.filter(
      (r) => !r.removed && r.active !== false,
    );
    if (!active.length)
      errors.configurations = "Add at least one active configuration.";
    for (const row of active)
      if (Object.keys(configurationErrors(row)).length)
        errors.configurations =
          "Complete the configuration cards before continuing.";
    if (!values.priceOnRequest) {
      if (!(Number(values.startingPrice) > 0))
        errors.startingPrice =
          "Enter a project starting price greater than zero.";
      if (!values.currency) errors.currency = "Choose the project currency.";
      if (
        values.maximumPrice != null &&
        values.maximumPrice !== "" &&
        Number(values.maximumPrice) < Number(values.startingPrice)
      )
        errors.maximumPrice =
          "Maximum price cannot be lower than the starting price.";
    }
  }
  if (step === 4) {
    const images = media.filter((r) => !r.removed);
    if (!images.some((r) => r.category === "Cover" && r.url))
      errors.media = "Add an image and select it as the cover.";
    if (images.some((r) => !r.classification))
      errors.media = "Choose the classification for every image.";
  }
  return errors;
}
export function suggestedPrice(configurations: Data[]) {
  const active = configurations.filter((c) => c.active !== false && !c.removed);
  if (
    !active.length ||
    active.some(
      (c) =>
        !["EXACT", "RANGE"].includes(str(c.priceMode)) ||
        !(Number(c.startingPrice) > 0) ||
        (c.priceMode === "RANGE" &&
          (!(Number(c.maximumPrice) > 0) ||
            Number(c.maximumPrice) < Number(c.startingPrice))) ||
        !c.currency,
    )
  )
    return null;
  const currencies = new Set(active.map((c) => c.currency));
  return currencies.size === 1
    ? {
        currency: str(active[0].currency),
        price: Math.min(...active.map((c) => Number(c.startingPrice))),
      }
    : null;
}
export function formatPrice(amount: unknown, currency: unknown): string {
  const value = Number(amount),
    code = str(currency) || "INR";
  if (!Number.isFinite(value) || value <= 0) return "Price on request";
  if (code === "INR")
    return value >= 1e7
      ? `₹${Number((value / 1e7).toFixed(2))} crore`
      : value >= 1e5
        ? `₹${Number((value / 1e5).toFixed(2))} lakh`
        : `₹${value.toLocaleString("en-IN")}`;
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${code} ${value.toLocaleString("en")}`;
  }
}
