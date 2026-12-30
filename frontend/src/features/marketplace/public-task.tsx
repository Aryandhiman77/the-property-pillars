"use client";

import {localePrefix,localeHome} from "@the-property-pillar/contracts";
import {requestId as createRequestId} from "@/lib/request-id";
import {LoadingRows} from "@/components/ui/loading-skeleton";

import dynamic from "next/dynamic";
import MuiButton from "@mui/material/Button";

import {useTranslations} from "next-intl";

import Link from "next/link";
import {ArrowRight, Building2, ChevronDown} from "lucide-react";
import {useRouter} from "next/navigation";
import {useCallback, useEffect, useRef, useState} from "react";
import toast from "react-hot-toast";
import {leadCreatorRoles, leadVisitorLabels, leadVisitorTypes, type LeadVisitorType, workspaceSubmissionStatuses} from "@the-property-pillar/contracts";
import {publicTaskHref, publicTasks, type PublicTaskPath} from "@/config/public-tasks";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {useMobilePrompt} from "@/features/auth/mobile-auth";
import {loginHref, loginRequestEvent} from "@/features/auth/login-return";
import {getCollectionDescriptor} from "@/features/dashboard/collection-config";
import {FeaturePlacement} from "@/features/dashboard/feature-placement";
import {roleConfigs} from "@/features/dashboard/role-config";
import type {WorkspaceItem} from "@/features/dashboard/types";
import type {WorkspaceMutation} from "@/features/dashboard/workspace-form";
import {ApiClientError, apiRequest} from "@/lib/api/client";
import {LoanEnquiryForm} from "./loan-enquiry-form";
import {usePropertyContactProfile} from "./property-contact-profile";
import styles from "./public-task.module.css";

const formLoading = () => <LoadingRows label="Opening form" count={4} />;
const LocalListingForm = dynamic(() => import("../dashboard/local-listing-draft").then(m => m.LocalListingForm), {loading: formLoading});
const WorkspaceForm = dynamic(() => import("../dashboard/workspace-form").then(m => m.WorkspaceForm), {loading: formLoading});
const ProjectWizard = dynamic(() => import("../projects/project-wizard").then(m => m.ProjectWizard), {loading: formLoading});
const ProjectWorkbench = dynamic(() => import("../projects/workbench").then(m => m.ProjectWorkbench), {loading: formLoading});

const taskInstructions: Record<PublicTaskPath, string> = {
  "post-property": "Enter the asking price, area, location and property type. Add a clear photo before submitting for review.",
  "properties/enquire": "Choose the property or project and how you would like the listing owner to follow up.",
  "properties/save-search": "Specify your location and price range. Your saved criteria will be available in your dashboard.",
  "materials/request-quote": "Choose a delivery city and add a category, unit and quantity for each item you need.",
  "materials/add-product": "Choose the material category and selling unit. Add the brand, product photos, pricing, availability and delivery details. Save a draft if you need to finish later.",
  "professionals/request": "Choose a published professional and describe what you need and where the work is located.",
  "professionals/register": "Describe your service and the areas you cover. Add your qualifications or experience and choose which contact details can appear publicly.",
  "jobs/apply": "Choose an open job and provide your name, email, mobile number and résumé.",
  "jobs/post": "Recruit for a real estate, property or construction vacancy. Choose a job category and keep employment type separate from work mode. Drafts stay private; publishing requires the existing content review. To book repair work, use Skilled Workers instead.",
  "workers/register": "Add your trade, working city, daily rate and contact number. You can manage availability from your dashboard after review.",
  "dealers/register": "Enter your agency details, service cities and contact preferences. Complete the registration fields before submitting for review.",
  "projects/new": "Enter the project location, registration details and starting price. Add a project photo for review.",
  "finance-services/apply": "Provide your contact details and requested amount. Confirm that the team can contact you about this enquiry.",
  "support/report": "Choose the closest issue category and describe what happened.",
};

const draftLifetime = 25 * 60_000;
const draftKey = (path: PublicTaskPath) => "tpp-login-draft:" + window.location.pathname + window.location.search +
  (path === "finance-services/apply" ? "#loan-enquiry" : "");

export function PublicTask({locale, path, initial, project, embedded = false, initialProjectListing = false, projectId}: {
  locale: string; path: PublicTaskPath; initial: WorkspaceMutation; project: boolean; embedded?: boolean; initialProjectListing?: boolean; projectId?: string;
}) {
  const task = publicTasks[path];
  const t = useTranslations("Site");
  const isLoan = task.collection === "loanInquiries";
  const router = useRouter();
  const lead = ["propertyInquiries", "loanInquiries", "materialRfqs", "serviceInquiries"].includes(task.collection);
  const auth = useMarketplaceAuth();
  const mobile = useMobilePrompt();
  const contact = usePropertyContactProfile(lead || path === "post-property");
  const submissionId = useRef("");
  const [saved, setSaved] = useState<WorkspaceItem | null>(null);
  const [restored, setRestored] = useState<WorkspaceMutation | null>(null);
  const [switching, setSwitching] = useState(false);
  const [builderListingKind,setBuilderListingKind]=useState(initialProjectListing ? "Project" : "Individual property");
  const [projectVisited,setProjectVisited]=useState(initialProjectListing);
  const [switchError, setSwitchError] = useState("");
  const draft = useRef<WorkspaceMutation>(null);
  const resultPanel = useRef<HTMLDivElement>(null);
  const accessNotice = useRef<HTMLDivElement>(null);
  const session = auth?.session;
  const [temporaryOwner] = useState(() => createRequestId());
  const [sourceKey, setSourceKey] = useState<string>();
  const owner = session ? contact.accountId || contact.email || contact.phone || temporaryOwner : "guest";
  const draftId = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("draft");
  const storageKey = `tpp:listing:${owner}:${draftId || initial.data?.propertyCategory || "new"}`;
  const [resumedProperty, setResumedProperty] = useState<WorkspaceItem>();
  useEffect(() => {
    if (path !== "post-property" || !session || !draftId) return;
    const controller = new AbortController();
    void apiRequest<WorkspaceItem>("/workspace/properties/" + encodeURIComponent(draftId), {signal: controller.signal})
      .then(item => {
        if (controller.signal.aborted) return;
        if (item.status === "DRAFT") setResumedProperty(item);
        else setSaved(item);
      })
      .catch(error => {
        if (!controller.signal.aborted) setSwitchError(error instanceof Error ? error.message : "Could not open this draft.");
      });
    return () => controller.abort();
  }, [path, session, draftId]);
  const guestLead = lead && !session && auth?.state !== "loading";
  const base = getCollectionDescriptor(task.collection);
  const descriptor = lead ? {...base, createRoles: leadCreatorRoles, fields: [
    ...(!base.fields.some(({key}) => key === "fullName") ? [{key: "fullName", label: "Full name", type: "text" as const, required: true}] : []),
    ...base.fields.map((field) => ["fullName", "phone"].includes(field.key) ? {...field, required: true} : field),
    ...(guestLead ? [{key: "visitorType", label: "Which best describes you?", type: "select" as const, required: true,
      options: leadVisitorTypes.map((value) => ({value, label: leadVisitorLabels[value]}))}] : []),
  ]} : task.collection === "grievances"
    ? {...base, fields: base.fields.filter(({key}) => key !== "resolutionNote")}
    : base;
  const roles = [...new Set(descriptor.createRoles.filter(role => role !== "ADMIN"))].map((role) => ({
    role, label: roleConfigs[role].label, description: roleConfigs[role].description, icon: roleConfigs[role].icon,
  }));
  const allowed = Boolean(session && descriptor.createRoles.includes(session.role));
  const missingListingContact = [!contact.emailVerified && "email address", !contact.phoneVerified && "mobile number"].filter(Boolean).join(" and ");
  const listingBlocked = path==="post-property" && allowed && (!contact.ready || Boolean(missingListingContact));
  const canSubmit = (allowed && !listingBlocked) || (lead && !session && auth?.state === "guest");
  const workspace = `${localePrefix(locale)}/dashboard?view=${task.collection}`;

  useEffect(() => {
    try {
      const key = draftKey(path);
      const entry = sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      if (entry) {
        const {value, expires, filesFrom} = JSON.parse(entry);
        if (expires > Date.now() && value && typeof value.title === "string" && value.data && typeof value.data === "object") {
          setRestored(value);
          if(typeof filesFrom === "string" && filesFrom.startsWith("tpp:listing:"))setSourceKey(filesFrom);
        }
      }
    } catch {}
  }, [path, project]);
  useEffect(() => {
    if (saved) resultPanel.current?.focus();
  }, [saved]);

  const requestAccess = useCallback(() => {
    try {
      if (draft.current) sessionStorage.setItem(draftKey(path), JSON.stringify({value: draft.current, filesFrom: path === "post-property" ? storageKey : undefined, expires: Date.now() + draftLifetime}));
    } catch {}
    const next = window.location.pathname + window.location.search + window.location.hash;
    router.push(loginHref(locale, next));
  }, [locale, path, storageKey, router]);

  useEffect(() => {
    if (saved || session) return;
    function handle(event: Event) { event.preventDefault(); requestAccess(); }
    window.addEventListener(loginRequestEvent, handle);
    return () => window.removeEventListener(loginRequestEvent, handle);
  }, [requestAccess, saved, session]);

  async function switchAccount() {
    if (switching) return;
    setSwitchError("");
    setSwitching(true);
    try {
      await apiRequest("/auth/logout", {method: "POST"});
      requestAccess();
    } catch (error) {
      setSwitchError(error instanceof Error ? error.message : "Could not switch accounts. Try again.");
      setSwitching(false);
    }
  }

  async function handleUnavailableSubmit() {
    if (!session && auth?.state === "guest") {
      if (path === "post-property") {
        const value=draft.current;
        const verified=await mobile.verify({mode:"sign-in",roles,requireEmail:true});
        if (verified) {
          if (value) setRestored(value);
          setSourceKey(storageKey);
          await auth.refresh();
        }
        return;
      }
      requestAccess();
      return;
    }
    accessNotice.current?.focus();
  }

  async function save(payload: WorkspaceMutation) {
    try {
      if (lead && !submissionId.current) submissionId.current = createRequestId();
      if (lead && !session) {
        const identity = await mobile.verify({scope: "workspace:" + task.collection, requestId: submissionId.current,
          identity: {fullName: String(payload.data?.fullName ?? ""), phone: String(payload.data?.phone ?? ""), visitorType: payload.data?.visitorType as LeadVisitorType}});
        if (!identity || identity === true) return false as const;
        payload = {...payload, data: {...payload.data, fullName: identity.fullName, phone: identity.phone}};
      }
      const {savedPropertyId,...mutation}=payload;
      const record = await apiRequest<WorkspaceItem>(`/workspace/${task.collection}`+(savedPropertyId?"/"+savedPropertyId:""), {method: savedPropertyId?"PATCH":"POST", body: {
        ...mutation, ...(lead ? {requestId: submissionId.current, locale} : {}),
      }});
      setSaved(record);
      toast.success(isLoan ? "Loan enquiry received" : record.status === "DRAFT" ? "Draft saved" : "Submission saved");
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401 && error.code !== "OTP_REQUIRED") {
        if (session) {
          try {
            await apiRequest("/auth/session");
          } catch (sessionError) {
            if (sessionError instanceof ApiClientError && sessionError.status === 401) {
              requestAccess();
              return false as const;
            }
            throw sessionError;
          }
          throw error;
        }
        requestAccess();
        return false as const;
      }
      throw error;
    }
  }

  const projectWizard = <ProjectWizard locale={locale} initialId={projectId}
    onExit={() => router.push(`${localePrefix(locale)}/dashboard?view=builderProjects`)} />;
  if(path==="projects/new")return <div className={styles.task} data-project-workflow="true">{session?.role==="BUILDER"?projectWizard:session?.role==="ADMIN"?<ProjectWorkbench locale={locale} admin startCreating/>:auth?.state==="loading"?<p aria-busy="true">Loading account…</p>:session?<section className={styles.builderAccess} aria-labelledby="builder-access-title"><span className={styles.builderAccessIcon}><Building2 size={30} aria-hidden="true"/></span><div><h1 id="builder-access-title">A Builder account is required</h1><p>Create and manage development projects with a Builder account. Open your profile to review your account details.</p><Link className="market-button" href={`${localePrefix(locale)}/dashboard?view=profile`}>Open account profile <ArrowRight size={18} aria-hidden="true"/></Link><Link className={styles.builderBrowse} href={`${localePrefix(locale)}/projects`}>Browse builder projects</Link></div></section>:<MuiButton type="submit" className="market-button" onClick={requestAccess}>Sign in to list a project</MuiButton>}</div>;
  const listingChoice=path==="post-property"&&session?.role==="BUILDER"&&!draftId?<fieldset className={styles.listingChoice}><legend>Listing for</legend><div className={styles.listingOptions}>
    {[{value:"Individual property",title:"Individual property",description:"List one apartment, house, villa, plot, shop or office."},{value:"Project",title:"Builder project",description:"List a complete development with configurations, amenities and project pricing."}].map(option=><button type="button" key={option.value} aria-pressed={builderListingKind===option.value} onClick={()=>{setBuilderListingKind(option.value);if(option.value==="Project")setProjectVisited(true);}}><strong>{option.title}</strong><small>{option.description}</small></button>)}
    </div></fieldset>:null;
  const otherEnquiry = project ? undefined : new URLSearchParams({kind: "project"});
  const listing = path === "post-property";
  const materialListing = path === "materials/add-product";
  const FormComponent = listing ? LocalListingForm : WorkspaceForm;


  return <div className={`${styles.task} ${embedded ? styles.embedded : listing || materialListing ? styles.listingPage : ""} ${materialListing ? styles.materialPage : ""}`} data-project-workflow={listingChoice&&builderListingKind==="Project"?"true":undefined}>
    {listingChoice}
    {listingChoice&&projectVisited&&<div hidden={builderListingKind!=="Project"}>{projectWizard}</div>}
    <div hidden={!!listingChoice&&builderListingKind==="Project"}>
    {!listing && !materialListing && <header>
      {!embedded && <h1 id="public-task-title">{t(task.title)}</h1>}
      <p>{locale !== "en" ? t("formIntro") : isLoan ? "Share your contact and loan details so our team can review your request and follow up." : descriptor.description}</p>
      {path === "properties/enquire" && <Link className="market-text-link" href={publicTaskHref(locale, path, otherEnquiry)}>
        {project ? "Enquire about a property" : "Enquire about a builder project"}
      </Link>}
    </header>}
    {!listing && !saved && <details className={styles.taskGuide}>
      <summary>{t("formHelp")}{materialListing && <ChevronDown size={18} aria-hidden="true"/>}</summary>
      <ol>
        {locale === "en" && <li>{taskInstructions[path]}</li>}
        <li>{lead ? "Verify your mobile number when submitting as a guest." : t("formHelpSignIn")}</li>
        <li>{t("formHelpTrack")}</li>
      </ol>
    </details>}
    {saved ? <div className={styles.notice} role="status" ref={resultPanel} tabIndex={-1}>
      <h2>{isLoan ? "Loan enquiry received" : saved.status === "DRAFT" ? "Draft saved" : materialListing && ["PUBLISHED", "OUT_OF_STOCK"].includes(saved.status) ? "Material published" : "Submission saved"}</h2>
      <p>Reference <strong>{saved.id}</strong></p>
      <p>Status <strong>{isLoan && saved.status === "NEW" ? "New" : saved.status.replaceAll("_", " ")}</strong></p>
      {isLoan && <p>Our team will review the details and follow up using the contact information you provided.</p>}
      {materialListing && ["PUBLISHED", "OUT_OF_STOCK"].includes(saved.status) && <p>Your material is now listed in the public catalogue. <Link className="market-text-link" href={`${localePrefix(locale)}/materials/${saved.id}`}>View material</Link></p>}
      {task.collection === "properties" && saved.status === "PENDING_REVIEW" && <p>Your property will appear in marketplace search after an admin publishes it.</p>}
      <FeaturePlacement collection={task.collection} item={saved} />
      {session && <Link className="market-button" href={workspace}>{isLoan ? "Track loan enquiry" : "Manage in dashboard"}</Link>}
    </div> : <>
      {!session && (!listing || auth?.state === "error") && auth?.state !== "loading" && (!lead || auth?.state === "error") && <div className={styles.notice} ref={accessNotice} tabIndex={-1}>
        {auth?.state === "error" ? <p>Account service is unavailable. Your form is still here. <MuiButton type="button" className="market-text-link" onClick={() => void auth.refresh()}>Retry account connection</MuiButton></p>
          : locale === "en" ? <p>Start filling the form below. <MuiButton type="button" className="market-text-link" onClick={requestAccess}>Sign in or register</MuiButton> when you are ready to submit.</p>
            : <p>{t("formHelpSignIn")} <MuiButton type="button" className="market-text-link" onClick={requestAccess}>{t("signIn")}</MuiButton></p>}
      </div>}
      {listingBlocked && contact.ready && <div className={styles.notice} ref={accessNotice} tabIndex={-1}><p>Verify your {missingListingContact} before posting a property.</p><Link className="market-text-link" href={`${localePrefix(locale)}/dashboard?view=profile`}>Open account settings</Link></div>}
      {session && !allowed && <div className={styles.notice} role="status" ref={accessNotice} tabIndex={-1}>
        <p>This task requires one of these accounts: {roles.map(({label}) => label).join(", ")}. You are signed in as {roleConfigs[session.role].label}.</p>
        <MuiButton className="market-text-link" type="button" disabled={switching} onClick={() => void switchAccount()}>Switch account</MuiButton>
        {switchError && <p role="alert">{switchError}</p>}
      </div>}
      {listing && draftId && switchError && <p className={styles.notice} role="alert">{switchError}</p>}
      {session && allowed && restored && <p className={styles.notice} role="status">Your form has been restored. Review your information and submit when ready.</p>}
      {isLoan ? <LoanEnquiryForm key={String(Boolean(restored))} initial={restored ?? initial}
        canSubmit={canSubmit} guestLead={guestLead} contactDefaults={contact} requestAccess={handleUnavailableSubmit} draftRef={draft} onSave={save} />
      : (materialListing && (!auth || auth.state === "loading")) || (listing && (auth?.state === "loading" || !contact.ready || (draftId && session && !resumedProperty && !switchError))) ? <LoadingRows label="Opening listing form" count={4} />
      : <FormComponent sourceKey={sourceKey} storageKey={storageKey} key={`${path}:${storageKey}:${project}:${resumedProperty?.id??Boolean(restored)}`} descriptor={descriptor} posterRole={session?.role} onClose={() => undefined} onSave={save} publicTask={{resumedProperty,
        onCancel: listing ? () => router.push(localeHome(locale)) : undefined,
        action: task.action, initial: restored ?? initial, canSubmit, contactDefaults: lead || listing ? contact : undefined,
        requestAccess: handleUnavailableSubmit, draftRef: draft,
        allowDraft: Boolean(session) && ["materialRfqs", "materialProducts"].includes(task.collection),
        submitStatus: workspaceSubmissionStatuses[task.collection as keyof typeof workspaceSubmissionStatuses],
      }} />}
      {session && !allowed && <Link className="market-text-link" href={workspace}>Open dashboard</Link>}
    </>}
    </div>
    {mobile.dialog}
  </div>;
}

