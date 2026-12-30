import { Prisma, type ProfileVerification } from "@prisma/client";
import {
  roleSections,
  profileFieldRequired,
  normalizeProfileUrl,
  listingCurrencyCodes,
  siteLocales,
  type ProfileField,
  type ProfileRole,
} from "@the-property-pillar/contracts";
import { z } from "zod";
import { prisma } from "../database/prisma.js";
import {isGoogleMapsLink} from "@the-property-pillar/contracts";
import {mapLocationSchema,resolveMapLink} from "../workspace/map-location.js";
import { ApiError } from "../utils/api-error.js";
import { profileRelations, saveDetail } from "./details.js";
import {catalogueRows} from "./catalogue.js";
import {isCatalogueKind} from "./catalogue-metadata.js";
import { activeMasters } from "./masters.js";
import type { AuthSessionContext } from "../types/auth.js";

import { reconcileProfile } from "./legacy.js";
import {syncWorkerListing} from "./worker-listing.js";
import {nearestDeliveryCity} from "../locations/delivery-cities.js";
import {syncWorkerAddress} from "./address-location.js";
import {validateWorkerOptions} from "./worker-options.js";
import {workerTravelChanged} from "../skilled-services/service.js";

type Tx = Prisma.TransactionClient;
export const roleOf = (role: string): ProfileRole => {
  if (!Object.hasOwn(roleSections, role))
    throw new ApiError(
      403,
      "NO_MARKETPLACE_PROFILE",
      "This role has no marketplace profile.",
    );
  return role as ProfileRole;
};
export const invalid = (field: string, message: string) =>
  new ApiError(422, "INVALID_PROFILE", message, { [field]: [message] });
export const conflict = () =>
  new ApiError(
    409,
    "PROFILE_CHANGED",
    "This profile changed. Reload before saving or reviewing it.",
  );
export async function ensureProfile(session: AuthSessionContext) {
  const role = roleOf(session.role);
  const profile = await prisma.domainProfile.upsert({
    where: { userId_role: { userId: session.userId, role } },
    update: {},
    create: {
      userId: session.userId,
      role,
      [profileRelations[role]]: { create: {} },
    },
  }).catch(async(error:unknown)=>{
    // The nested role row prevents a native database upsert. Two initial
    // profile/completion reads may race to create the same user-role record.
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002"){
      const created=await prisma.domainProfile.findUnique({where:{userId_role:{userId:session.userId,role}}});
      if(created)return created;
    }
    throw error;
  });
  await reconcileProfile(profile, session.tenantId);
  if(role==="BLUE_COLLAR_WORKER")await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
    await syncWorkerAddress(tx,session.userId,session.tenantId);
  });
  return profile;
}
export const fileInfo = {
  id: true,
  field: true,
  category: true,
  visibility: true,
  originalName: true,
  mime: true,
  size: true,
  createdAt: true,
} as const;
const attached = {
  user: {
    select: {
      id: true,
      tenantId: true,
      role: true,
      fullName: true,
      email: true,
      phone: true,
      phoneVerifiedAt: true,
      emailVerifiedAt: true,
      pendingRegistrationPhone: true,
      profileLogoUrl: true,
      profileLocation: true,
    },
  },
  choices: {
    include: {
      master: {
        select: {
          id: true,
          kind: true,
          name: true,
          code:true,
          parentId: true,
          active: true,
        },
      },
    },
  },
  files: { select: fileInfo, orderBy: { createdAt: "desc" } },
  history: { orderBy: { createdAt: "desc" }, take: 30 },
  buyerProfile: true,
  ownerProfile: true,
  dealerProfile: true,
  builderProfile: true,
  vendorProfile: true,
  professionalProfile: true,
  jobSeekerProfile: true,
  workerProfile: true,
} satisfies Prisma.DomainProfileInclude;
export async function snapshot(tx: Tx, id: string, tenantId: string) {
  const p = await tx.domainProfile.findFirst({
    where: { id, user: { tenantId } },
    include: attached,
  });
  if (!p || p.user.role !== p.role)
    throw new ApiError(404, "PROFILE_NOT_FOUND", "Profile not found.");
  const role = roleOf(p.role);
  const values: Record<string, unknown> = { ...p[profileRelations[role]] };
  delete values.listingContentHash;
  const workerListing=role==='BLUE_COLLAR_WORKER'?await tx.workspaceItem.findFirst({where:{tenantId,ownerId:p.user.id,collection:'WORKER_PROFILES'},orderBy:{createdAt:'asc'},select:{status:true,publicAt:true}}):null;
  values.googleMapsUrl=p.googleMapsUrl;
  const address = await tx.userAddress.findFirst({where:{userId:p.user.id,tenantId},orderBy:[{isDefault:"desc"},{createdAt:"asc"}],select:{postalCode:true}});
  if(role==="BLUE_COLLAR_WORKER") values.sharedAddressPostalCode=address?.postalCode??"";
  values.useMobileForWhatsapp=p.useMobileForWhatsapp;
  if (role === "DEALER" || role === "BUILDER" || role==="VENDOR") {
    values.localityText ??= p.choices.find(c => c.field === "locality")?.master.name ?? null;
  }
  if(role==="PROFESSIONAL"||role==="BLUE_COLLAR_WORKER")values.localityText ??= p.choices.filter(c=>c.field===(role==="PROFESSIONAL"?"localitiesServed":"localities")).map(c=>c.master.name).join(", ")||null;
  if (role === "DEALER") {
    values.establishedMonth ??= values.establishedYear ? String(values.establishedYear) + "-01" : null;
    if (!Array.isArray(values.locationsServed) || !values.locationsServed.length)
      values.locationsServed = p.choices.filter(c => c.field === "citiesServed").map(c => ({
        kind: "city", value: c.master.name, context: "", country: "", id: null,
      }));
  }
  delete values.profileId;
  for (const f of roleSections[role].flatMap((s) => s.fields)) {
    const choices = p.choices.filter((c) => c.field === f.key);
    if (f.kind === "master") values[f.key] = choices[0]?.masterId ?? null;
    if (f.kind === "masters") values[f.key] = choices.map((c) => c.masterId);
    if (f.kind === "file")
      values[f.key] = p.files.find((file) => file.field === f.key)?.id ?? null;
  }
  const selected = p.choices.map(c => c.master);
  // Older builder markets stored cities without the country/state chain.
  if(role==="BUILDER"){
    for(const [child,field,kind] of [["cities","states","STATE"],["states","countries","COUNTRY"]] as const){
      const ids=Array.isArray(values[child])?values[child] as string[]:[];
      const saved=Array.isArray(values[field])?values[field] as string[]:[];
      const parents=[...new Set(ids.flatMap(id=>selected.find(o=>o.id===id)?.parentId??[]))];
      if(!parents.length)continue;
      const ancestors=await tx.masterItem.findMany({where:{tenantId,kind,id:{in:parents}},select:attached.choices.include.master.select});
      values[field]=[...new Set([...saved,...ancestors.map(o=>o.id)])];
      for(const ancestor of ancestors)if(!selected.some(o=>o.id===ancestor.id))selected.push(ancestor);
    }
  }
  // Older Worker profiles saved a canonical city or state without all its ancestors.
  if (role === "BLUE_COLLAR_WORKER") {
    for(const field of ["country","state","city"])if(!values[field])values[field]=p.choices.find(choice=>choice.field===field)?.masterId??null;
    for (const [child, field, kind] of [["city", "state", "STATE"], ["state", "country", "COUNTRY"]] as const) {
      const parentId = selected.find(o => o.id === values[child])?.parentId;
      if (values[field] || !parentId) continue;
      const master = await tx.masterItem.findFirst({
        where: {id: parentId, tenantId, kind}, select: attached.choices.include.master.select,
      });
      if (master) { values[field] = master.id; selected.push(master); }
    }
  }
  const { pendingRegistrationPhone, ...account } = p.user;
  account.phone ??= pendingRegistrationPhone;
  return {
    id: p.id,
    role,
    revision: p.revision,
    verification: p.verification,
    account,
    values,
    selected,
    files: p.files,
    history: p.history,
    completion: completion(role, values, p.user,selected,Boolean(address)),
    listing:role==='BLUE_COLLAR_WORKER'?{listed:Boolean(workerListing?.publicAt&&['AVAILABLE','BUSY'].includes(workerListing.status)),status:workerListing?.status??'DRAFT',checkedAt:p.workerProfile?.listingCheckedAt??null}:undefined,
  };
}
const present = (v: unknown) =>
  v !== null &&
  v !== undefined &&
  v !== "" &&
  (!Array.isArray(v) || v.length > 0);
export function completion(
  role: ProfileRole,
  values: Record<string, unknown>,
  user: { fullName: string; phone: string | null; email: string | null; profileLogoUrl?: string | null; emailVerifiedAt?: Date | null; phoneVerifiedAt?: Date | null },
  selected:readonly {id:string;name:string;code?:string}[]=[],
  hasSavedAddress = false,
) {
  const sections = [
    {
      key: "Account",
      missing: [
        ...(!user.fullName ? ["Full name"] : []),
        ...(!user.phone || !user.phoneVerifiedAt ? ["Verified mobile number"] : []),
        ...(!user.email || !user.emailVerifiedAt ? ["Verified email address"] : []),
        ...(role === "PROFESSIONAL" && !user.profileLogoUrl ? ["Account photo"] : []),
        ...(!hasSavedAddress || (role === "BLUE_COLLAR_WORKER" && (!values.sharedAddressPostalCode||!mapLocationSchema.safeParse({latitude:values.latitude,longitude:values.longitude}).success)) ? ["My addresses"] : []),
      ],
    },
    ...roleSections[role]
      .map((s) => {
        const required = s.fields.filter(f=>profileFieldRequired(f,values,selected));
        return {
          key: s.title,
          required: required.length > 0,
          missing: required
            .filter((f) => !present(values[f.key]) || role==="BLUE_COLLAR_WORKER"&&f.key==="googleMapsUrl"&&!mapLocationSchema.safeParse({latitude:values.latitude,longitude:values.longitude}).success)
            .map((f) => f.label),
        };
      })
      .filter((s) => s.required),
  ];
  if(role==="BLUE_COLLAR_WORKER"){
    const accountFields=sections.findIndex((section,index)=>index>0&&section.key==="Account");
    if(accountFields>=0){sections[0]!.missing.push(...sections[accountFields]!.missing);sections.splice(accountFields,1);}
  }
  const completedSections = sections
    .filter((s) => !s.missing.length)
    .map((s) => s.key);
  const incompleteSections = sections.filter((s) => s.missing.length);
  const requiredCount = 4 + Number(role === "PROFESSIONAL") + roleSections[role].flatMap(section=>section.fields).filter(field=>profileFieldRequired(field,values,selected)).length;
  const missingCount = incompleteSections.reduce((count,section)=>count+section.missing.length,0);
  return {
    percentage: Math.round(100 * (requiredCount - missingCount) / requiredCount),
    completedSections,
    incompleteSections,
    sections,
    nextRecommendedActions: incompleteSections.map(
      (s) => "Complete " + s.key.toLowerCase() + " - " + s.missing[0],
    ),
  };
}
export function fieldSchema(f: ProfileField): z.ZodTypeAny {
  const text = z.string().trim().min(1).max(180);
  const options = (values: readonly string[]) =>
    text.refine((v) => values.includes(v), "Select a listed option.");
  switch (f.kind) {
    case "boolean":
      return z.boolean();
    case "number":
      return z.number().finite().nonnegative().max(1e15);
    case "integer":
    case "years":
    case "year":
    case "months":
      return z
        .number()
        .int()
        .min(f.kind === "year" ? 1800 : 0)
        .max(
          f.kind === "year"
            ? new Date().getFullYear()
            : f.kind === "years"
              ? 100
              : f.kind === "months"
                ? 11
                : 1e7,
        );
    case "latitude":
      return z.number().min(-90).max(90);
    case "longitude":
      return z.number().min(-180).max(180);
    case "phone":
      return z
        .string()
        .regex(
          /^\+[1-9]\d{6,14}$/,
          "Include a valid international calling code.",
        );
    case "email":
      return text.email();
    case "date":
      return z.string().date();
    case "month":
      return z.string().regex(/^(18|19|20)\d{2}-(0[1-9]|1[0-2])$/, "Choose a month and year.")
        .refine(value => value <= new Date().toISOString().slice(0, 7), "Established date cannot be in the future.");
    case "locations":
      return z.array(z.object({
        kind: z.enum(["state", "city", "locality", "project"]),
        value: text, context: z.string().trim().max(240), country: z.string().max(3), id: z.string().max(180).nullable(),
      }).strict()).max(100);
    case "url":
      return z
        .string()
        .transform(normalizeProfileUrl)
        .pipe(z.string().max(2048).url(`Enter a valid ${f.label.toLowerCase()}, for example https://example.com.`)
          .regex(/^https?:\/\//i, "Use an HTTP or HTTPS link."));
    case "currency":
      return options(listingCurrencyCodes);
    case "language":
      return options(siteLocales);
    case "languages":
      return z.array(options(siteLocales)).max(siteLocales.length);
    case "select":
      return options(f.options!);
    case "many":
      return z.array(options(f.options!)).max(f.options!.length);
    case "masters":
      return z.array(text).max(100);
    case "rows":
      return z
        .array(
          z
            .object(
              Object.fromEntries(
                f.fields!.map((c) => [
                  c.key,
                  c.required ? fieldSchema(c) : fieldSchema(c).nullish(),
                ]),
              ),
            )
            .strict(),
        )
        .max(40);
    case "long":
      return z.string().trim().max(5000);
    default:
      return text;
  }
}
export async function bump(
  tx: Tx,
  p: { id: string; revision: number; verification: ProfileVerification },
  actorId: string,
  next: ProfileVerification,
  reason: string,
) {
  const write = await tx.domainProfile.updateMany({
    where: { id: p.id, revision: p.revision, verification: p.verification },
    data: { revision: { increment: 1 }, verification: next },
  });
  if (write.count !== 1) throw conflict();
  if (next !== p.verification)
    await tx.profileDecision.create({
      data: {
        profileId: p.id,
        actorId,
        revision: p.revision + 1,
        fromState: p.verification,
        toState: next,
        reason,
      },
    });
}
export const editState = (state: ProfileVerification) =>
  state === "SUSPENDED" ? "SUSPENDED" : "NOT_SUBMITTED";
export async function saveSection(
  session: AuthSessionContext,
  id: string,
  section: string,
  values: Record<string, unknown>,
  revision: number,
  applyCurrencyToRates = false,
) {
  const role = roleOf(session.role);
  const sectionFields = roleSections[role].find((s) => s.title === section)?.fields;
  if(role==="BLUE_COLLAR_WORKER"&&["workerAddress","googleMapsUrl"].some(key=>Object.hasOwn(values,key)))throw invalid("location","Use My addresses to update your work location.");
  const fields = sectionFields;
  if (!fields)
    throw invalid("section", "Choose a profile section for your role.");
  const mapPin=values.googleMapsUrl&&isGoogleMapsLink(String(values.googleMapsUrl))?await resolveMapLink(String(values.googleMapsUrl)):null;
  if(role==="BLUE_COLLAR_WORKER"&&values.googleMapsUrl&&!mapPin)throw invalid("googleMapsUrl","Use your precise location or paste a Google Maps link containing a location pin.");
  if(role==="BLUE_COLLAR_WORKER"){
    // Loading the geographic index on a cold process must not hold DB locks
    // or consume the profile-save transaction's timeout.
    const location=mapPin??await prisma.workerProfile.findFirst({where:{profileId:id,profile:{userId:session.userId,user:{tenantId:session.tenantId}}},select:{latitude:true,longitude:true}});
    if(location?.latitude!=null&&location.longitude!=null)nearestDeliveryCity(location.latitude,location.longitude);
  }
  return prisma.$transaction(async (tx) => {
    const current = await snapshot(tx, id, session.tenantId);
    if (current.role !== role || current.account.id !== session.userId)
      throw new ApiError(403, "FORBIDDEN", "Profile access denied.");
    if (current.revision !== revision) throw conflict();
    const parsed: Record<string, unknown> = {};
    for (const [k, input] of Object.entries(values)) {
      if(k==="googleMapsUrl"&&input&&!isGoogleMapsLink(String(input)))throw invalid(k,"Enter a valid Google Maps place or share link.");
      const f = fields.find((f) => f.key === k && f.kind !== "file");
      if (!f) throw invalid(k, "This field cannot be changed here.");
      if (input === null || input === "" || (f.kind === "url" && typeof input === "string" && !input.trim()))
        parsed[k] = ["many", "masters", "languages", "rows", "locations"].includes(f.kind)
          ? []
          : null;
      else {
        const result = fieldSchema(f).safeParse(input);
        if (!result.success) throw invalid(k, result.error.issues[0]!.message);
        parsed[k] = result.data;
      }
    }
    if (
      !Object.entries(parsed).some(
        ([k, v]) =>
          JSON.stringify(current.values[k] ?? null) !== JSON.stringify(v),
      )
    )
      return current;
    const merged = { ...current.values, ...parsed };
    if(role==="BLUE_COLLAR_WORKER")validateWorkerOptions(merged,parsed);
    if(role==="VENDOR"&&section==="Supplies"){
      const ids=[...new Set([merged.categories,merged.brands].flatMap(value=>Array.isArray(value)?value.map(String):[]))];
      const selected=await tx.masterItem.findMany({where:{tenantId:session.tenantId,id:{in:ids}},select:{id:true,name:true,code:true}});
      for(const field of fields.filter(field=>field.otherFor))if(profileFieldRequired(field,merged,selected)&&!present(merged[field.key]))
        throw invalid(field.key,`Enter ${field.label.toLowerCase()} when you choose Other.`);
    }
    // Reusing a contact number requires the same mobile number verified on the account.
    if(section==="Account"&&fields.some(field=>field.key==="useMobileForWhatsapp")&&merged.useMobileForWhatsapp===true){
      if(!current.account.phoneVerifiedAt)throw invalid("whatsapp","Verify your mobile number before using it for WhatsApp.");
      if(!present(merged.whatsapp))throw invalid("whatsapp","WhatsApp number is required when you choose Yes.");
      if(merged.whatsapp!==current.account.phone)throw invalid("whatsapp","Use your verified mobile number, or choose No to enter a different WhatsApp number.");
    }
    if((section==="Registration"||(role==="PROFESSIONAL"&&section==="Experience"))&&merged.reraRegistered===true&&!present(merged.reraNumber))
      throw invalid("reraNumber","Enter your RERA registration number.");
    for (const [a, b] of [
      ["budgetMin", "budgetMax"],
      ["issueDate", "expiryDate"],
    ] as const) {
      if(role==="BUYER"&&a==="budgetMin")continue;
      if (present(merged[a]) && present(merged[b]) && merged[a]! > merged[b]!)
        throw invalid(b, "Enter a value on or after the minimum.");
    }
    const all = roleSections[role].flatMap((s) => s.fields);
    // Validate the complete dependent chain, including children saved in an earlier section.
    for (const f of all.filter((f) => f.master && f.parent)) {
      const v = merged[f.key],
        ids = Array.isArray(v) ? v : v ? [v] : [];
      if (!ids.length) continue;
      const parentValue = merged[f.parent!],
        parents = Array.isArray(parentValue)
          ? parentValue.map(String)
          : parentValue
            ? [String(parentValue)]
            : [];
      if (
        !parents.length ||
        (await tx.masterItem.count({
          where: {
            id: { in: ids as string[] },
            tenantId: session.tenantId,
            kind: f.master,
            parentId: { in: parents },
          },
        })) !== ids.length
      )
        throw invalid(
          f.key,
          "Choose a value belonging to the selected parent.",
        );
    }
    const countryMaster=typeof merged.country==="string"?await tx.masterItem.findFirst({where:{tenantId:session.tenantId,id:merged.country,kind:"COUNTRY"},select:{code:true}}):null;
    if(countryMaster)for(const f of all.filter(field=>field.master&&isCatalogueKind(field.master))){
      const value=merged[f.key],ids=(Array.isArray(value)?value:value?[value]:[]).map(String);
      if(!ids.length||merged.country===current.values.country&&JSON.stringify(value)===JSON.stringify(current.values[f.key]))continue;
      const eligible=await catalogueRows(session.tenantId,[f.master!],{country:countryMaster.code,includeInactive:true},tx);
      if(ids.some(id=>!eligible.some(row=>row.id===id)))throw invalid(f.key,"Choose a category supported in the selected country.");
    }
    async function choices(
      f: ProfileField,
      field: string,
      ids: string[],
      labelKey: string,
    ) {
      const unique = [...new Set(ids)];
      const prior = await tx.profileChoice.findMany({
        where: { profileId: id, field },
        select: { masterId: true },
      });
      const existing = prior.map((c) => c.masterId);
      const valid = await tx.masterItem.count({
        where: {
          tenantId: session.tenantId,
          kind: f.master,
          id: { in: unique },
          OR: [activeMasters(f.master!), { id: { in: existing } }],
        },
      });
      if (valid !== unique.length)
        throw invalid(labelKey, "Choose an active value from the list.");
      await tx.profileChoice.deleteMany({ where: { profileId: id, field } });
      await tx.profileChoice.createMany({
        data: unique.map((masterId) => ({ profileId: id, field, masterId })),
      });
    }
    const detail: Record<string, unknown> = {};
    for (const f of fields.filter((f) => Object.hasOwn(parsed, f.key))) {
      const v = parsed[f.key];
      if(f.key==="useMobileForWhatsapp"){
        await tx.domainProfile.update({where:{id},data:{useMobileForWhatsapp:typeof v==="boolean"?v:null}});
        continue;
      }
      if(f.key==="googleMapsUrl"){
        await tx.domainProfile.update({where:{id},data:{googleMapsUrl:v?String(v):null}});
        detail.latitude=mapPin?.latitude??null;
        detail.longitude=mapPin?.longitude??null;
        continue;
      }
      if (f.master) {
        await choices(
          f,
          f.key,
          Array.isArray(v) ? v : v ? [String(v)] : [],
          f.key,
        );
        continue;
      }
      if (f.kind === "rows") {
        const rows = v as Record<string, unknown>[];
        for (const sub of f.fields!) {
          const vals = rows
            .map((row) => row[sub.key])
            .filter(present)
            .map(String);
          if (sub.master)
            await choices(sub, f.key + "." + sub.key, vals, f.key);
          if (
            sub.kind === "file" &&
            vals.some(
              (fileId) =>
                !current.files.some(
                  (file) =>
                    file.id === fileId && file.field === f.key + "." + sub.key,
                ),
            )
          )
            throw invalid(
              f.key,
              "Choose a supporting document from this profile.",
            );
        }
        for (const row of rows)
          if (
            (row.startDate && row.endDate && row.endDate < row.startDate) ||
            (row.issueDate && row.expiryDate && row.expiryDate < row.issueDate)
          )
            throw invalid(f.key, "Check the start and end dates.");
      }
      detail[f.key] = v;
      if (f.key === "establishedMonth") detail.establishedYear = v ? Number(String(v).slice(0, 4)) : null;
    }
    if(applyCurrencyToRates && role==="BLUE_COLLAR_WORKER" && typeof parsed.currency==="string" && Array.isArray(current.values.rates)){
      detail.rates=current.values.rates.map((row:Record<string,unknown>)=>({...row,currency:parsed.currency}));
      validateWorkerOptions({...merged,rates:detail.rates},{rates:detail.rates});
    }
    await saveDetail(tx, role, id, detail);
    if(role==="BLUE_COLLAR_WORKER"&&typeof detail.travel==="boolean"&&detail.travel!==current.values.travel)await workerTravelChanged(tx,id,detail.travel,session.userId);
    await bump(
      tx,
      current,
      session.userId,
      editState(current.verification),
      "Profile section updated: " + section,
    );
    if(role==="BLUE_COLLAR_WORKER")await syncWorkerListing(tx,id);
    return snapshot(tx, id, session.tenantId);
  });
}
