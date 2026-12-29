"use client";

import {requestId as createRequestId} from "@/lib/request-id";
import {MaterialInput, MaterialSelect, MaterialTextarea} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";

import {CheckCircle2, Eye, Images, LoaderCircle, MessageCircle, Phone, Send, X} from "lucide-react";
import {leadVisitorTypes, normalizeContactPhone, type LeadVisitorType} from "@the-property-pillar/contracts";
import {useTranslations} from "next-intl";
import {useEffect, useId, useRef, useState, type FormEvent, type ReactNode} from "react";
import toast from "react-hot-toast";
import {ApiClientError, apiRequest} from "@/lib/api/client";
import {clearChangedField, fieldAttributes, focusInvalidControl, invalidControls, splitFieldErrors, type FieldErrors} from "@/lib/form-validation";
import {PhoneInput, formPhone} from "@/components/ui/phone-input";
import {useMobilePrompt, VisitorOptions} from "@/features/auth/mobile-auth";
import {usePropertyContactProfile} from "./property-contact-profile";
import {AdvertiserContactDialog,type ContactDisclosure} from "./advertiser-contact-dialog";
import styles from "./directory.module.css";

const fields = ["fullName", "email", "phone", "visitorType", "message", "consentAccepted"] as const;

export function PropertyContact({id, locale, masked, row, profileCard, inline = false, photos = false, contactRole, photoKind = "properties", professionalTitle, professionalServiceId, materialTitle, materialBulk=false, workerTitle, advertiser,iconOnly=false,triggerClassName,triggerLabel,renderActions,actionsClassName}: {id: string; locale: string; masked?: string; profileCard?: React.ReactNode; row?: boolean; inline?: boolean; photos?: boolean; contactRole?: string; professionalTitle?: string;professionalServiceId?:string; materialTitle?: string;materialBulk?:boolean;workerTitle?:string;iconOnly?:boolean;triggerClassName?:string;triggerLabel?:string;advertiser?: {id:string; phone:boolean; whatsapp:boolean; phoneEnquiry:boolean; whatsappEnquiry:boolean}; photoKind?: "properties" | "professionals" | "materials" | "projects";actionsClassName?:string;renderActions?:(actions:{enquire:()=>void;reveal:(channel:"phone"|"whatsapp")=>void;busy:boolean;canEnquire:boolean})=>ReactNode}) {
  const directInquiryTitle = materialTitle || workerTitle || professionalTitle;
  const t = useTranslations("Site");
  const labels = useTranslations("PropertyContact");
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef("");
  const pending = useRef(false);
  const revealAfterEnquiry = useRef(false);
  const verifiedForEnquiry=useRef(false),refreshOnClose=useRef(false),contactHandoff=useRef(false);
  const inlineFormHeight=useRef(0);
  const inlineDraft=useRef<Record<string,string>>({});
  const mobile = useMobilePrompt();
  const [open, setOpen] = useState(false);
  const [contactOpen,setContactOpen]=useState(false);
  const [contactChannel,setContactChannel]=useState<"phone"|"whatsapp">("phone");
  const [disclosure,setDisclosure]=useState<ContactDisclosure>();
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const {auth, signedIn, fullName, email, phone: profilePhone} = usePropertyContactProfile(inline || open || contactOpen);
  const loading = auth?.state === "loading";
  const canEnquire = auth?.session?.role !== "ADMIN";
  const subject = {properties: "property", professionals: "portfolio", materials: "product", projects: "project"}[photoKind];
  const enquiryTitle = materialTitle ? `${materialBulk?"Bulk enquiry":"Request quote"}: ${materialTitle}` : directInquiryTitle ? `Enquire with ${directInquiryTitle}` : photos ? `Request ${subject} photos` : t("enquireAboutProperty");
  const successTitle = directInquiryTitle ? "Enquiry sent" : photos ? "Photo request sent" : t("propertyEnquirySent");
  const directoryPhoto = photoKind === "professionals" || photoKind === "materials";
  const path = "/public/properties/" + encodeURIComponent(id);
  const professionalContact = Boolean(professionalTitle);
  const [professionalServices,setProfessionalServices]=useState<{id:string;name:string}[]>([]),[serviceError,setServiceError]=useState("");
  useEffect(()=>{if(!professionalContact||(!open&&!inline))return;const controller=new AbortController();setServiceError("");apiRequest<{id:string;name:string}[]>("/public/professionals/"+encodeURIComponent(id)+"/services",{signal:controller.signal}).then(setProfessionalServices).catch(error=>{if(!controller.signal.aborted)setServiceError(error.message);});return()=>controller.abort();},[professionalContact,open,inline,id]);
  function refreshVerifiedSession(){if(refreshOnClose.current){refreshOnClose.current=false;void auth?.refresh();}}

  useEffect(() => {
    if (photos || loading || !canEnquire) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("enquire") !== id) return;
    url.searchParams.delete("enquire");
    window.history.replaceState(null, "", url);
    if (inline) {
      formRef.current?.scrollIntoView({block: "nearest"});
      formRef.current?.querySelector("input")?.focus({preventScroll: true});
    } else {
      requestId.current = createRequestId();
      setOpen(true);
    }
  }, [id, loading, canEnquire, inline, photos]);

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  useEffect(() => {
    if (auth?.state === "guest") {
      verifiedForEnquiry.current=false;
      setPhone("");
      setWhatsapp("");
      setSubmitted(false);
      setContactOpen(false);setDisclosure(undefined);
      setNotice("");
    }
  }, [auth?.state]);

  function rememberInlineDraft(){
    if(!inline||!formRef.current)return;
    const values=new FormData(formRef.current);
    inlineDraft.current={...Object.fromEntries(Array.from(values.entries()).flatMap(([key,value])=>typeof value==="string"?[[key,value]]:[])),phone:formPhone(values)};
  }
  function openForm(forceModal=false) {
    setError("");
    setFieldErrors({});
    if (inline&&!forceModal) {
      setNotice(t("contactNeedsEnquiry"));
      formRef.current?.scrollIntoView({block: "nearest"});
      formRef.current?.querySelector("input")?.focus({preventScroll: true});
    } else {
      if(inline){inlineFormHeight.current=formRef.current?.getBoundingClientRect().height??0;rememberInlineDraft();}
      requestId.current = createRequestId();
      setOpen(true);
    }
  }

  async function loadNumber(channel: "phone" | "whatsapp" = "phone") {
    if (!signedIn) {revealAfterEnquiry.current=true;setContactChannel(channel);openForm(true); return;}
    setContactChannel(channel);
    if(disclosure?.[channel]){setContactOpen(true);return;}
    setContactOpen(true);
    setChecking(true);
    setNotice("");
    const endpoint = professionalContact ? "/public/contact-reveals/professionals/" + encodeURIComponent(id)
      : advertiser ? "/public/listing-profiles/" + encodeURIComponent(advertiser.id) + "/contact/" + encodeURIComponent(id) : path + "/contact";
    type Channels = ContactDisclosure;
    try {
      const result = await apiRequest<Channels>(endpoint+"?locale="+encodeURIComponent(locale),{method:"POST"}).catch((cause:unknown) => {
        if (cause instanceof ApiClientError && cause.status === 404) return {} as Channels;
        throw cause;
      });
      if (result[channel]) {
        setPhone(result.phone ?? "");
        setWhatsapp(result.whatsapp ?? "");
        setDisclosure(professionalContact ? {...result, advertiser: {id:advertiser?.id ?? id,name:professionalTitle!,role:"PROFESSIONAL"}} : result);
        return;
      }
      if (canEnquire) {setContactOpen(false);openForm();}
      else setNotice(t("contactLoadError"));
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 401) {setContactOpen(false);openForm();}
      else if(professionalContact&&cause instanceof ApiClientError&&cause.code==="CALLBACK_PHONE_REQUIRED"){setContactOpen(false);revealAfterEnquiry.current=true;openForm(true);setError("Verify your mobile number to share it with this professional.");}
      else setNotice(cause instanceof ApiClientError&&cause.code==="CALLBACK_PHONE_REQUIRED"?cause.message:t("contactLoadError"));
    } finally {
      setChecking(false);
    }
  }

  async function sendEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || submitted || loading || !canEnquire) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("fullName") ?? "").trim();
    const contactPhone = normalizeContactPhone(formPhone(values));
    const visitorType = values.get("visitorType") as LeadVisitorType;
    const invalid = invalidControls(form);
    const message = String(values.get("message") ?? "").trim();
    if (directInquiryTitle && !message) invalid.message = materialTitle ? "Enter the quantity and delivery details for this material." : workerTitle?"Describe the work you need help with.":"Enter a message for this professional.";
    if (name.length < 2) invalid.fullName = t("enquiryNameRequired");
    if (!contactPhone) invalid.phone = t("enquiryMobileInvalid");
    if (!signedIn && !leadVisitorTypes.includes(visitorType)) invalid.visitorType = labels("chooseVisitorType");
    setFieldErrors(invalid);
    setError("");
    if (Object.keys(invalid).length) {
      focusInvalidControl(form);
      return;
    }
    requestId.current ||= createRequestId();
    pending.current = true;
    setSending(true);
    try {
      if (!signedIn&&!verifiedForEnquiry.current) {
        const scope = directInquiryTitle ? "workspace:serviceInquiries"
          : (directoryPhoto ? "photos:" : photoKind === "projects" ? "project:" : "property:") + id;
        const verified = Boolean(await mobile.verify({scope, requestId: requestId.current, identity: {fullName: name, phone: contactPhone!, visitorType}}));
        if (!verified) return;
        verifiedForEnquiry.current=true;refreshOnClose.current=true;
      }else if(professionalContact&&revealAfterEnquiry.current&&!normalizeContactPhone(profilePhone)){
        if(!await mobile.verify({mode:"profile",identity:{phone:contactPhone!}}))return;
        refreshOnClose.current=true;
      }
      const endpoint = directoryPhoto ? `/public/${photoKind}/${encodeURIComponent(id)}/photo-enquiries`
        : photoKind === "projects" ? "/public/new-projects/" + encodeURIComponent(id) + "/enquiries" : path + "/enquiries";
      const emailAddress = values.get("email") || undefined;
      if(professionalContact&&revealAfterEnquiry.current){
        const details=await apiRequest<ContactDisclosure>("/public/contact-reveals/professionals/"+encodeURIComponent(id)+"?locale="+encodeURIComponent(locale),{method:"POST",body:{message,consentAccepted:values.get("consentAccepted")==="on"}});
        revealAfterEnquiry.current=false;setPhone(details.phone??"");setDisclosure({...details,advertiser:{id:advertiser?.id??id,name:professionalTitle!,role:"PROFESSIONAL"}});
        setSubmitted(true);contactHandoff.current=true;dialog.current?.close();setContactOpen(true);toast.success(successTitle);return;
      }
      if (directInquiryTitle) {
        const result = await apiRequest<{phone?: string}>("/workspace/serviceInquiries", {method: "POST", body: {
          title: directInquiryTitle,
          requestId: requestId.current,
          locale,
          data: {...(materialTitle ? {materialProductId: id} : workerTitle ? {workerProfileId: id} : {serviceProfileId: id,...(values.get("professionalServiceId")?{professionalServiceId:values.get("professionalServiceId")}:professionalServiceId?{professionalServiceId}:{})}), fullName: name, phone: contactPhone, email: emailAddress, message,
            consentAccepted: values.get("consentAccepted") === "on"},
        }});
        if (materialTitle) setPhone(result.phone ?? "");
      } else {
        const result = await apiRequest<{phone?: string; whatsapp?: string}>(endpoint, {method: "POST", body: {
          ...(advertiser ? {profileContact:true} : {}),
          ...(photoKind === "projects" ? {type: "PROJECT", consent: true} : {}),
          requestId: requestId.current,
          locale,
          fullName: name,
          email: emailAddress,
          phone: contactPhone,
          ...(photos ? {message: `Please share ${subject} photos.`} : {}),
          ...(!photos && message ? {message} : {}),
        }});
        setPhone(result.phone ?? "");
        setWhatsapp(result.whatsapp ?? "");
      }
      setSubmitted(true);
      setNotice("");
      toast.success(successTitle);
    } catch (cause) {
      if (cause instanceof ApiClientError && Object.keys(cause.fieldErrors).length) {
        const {fields: byField, general} = splitFieldErrors(cause.fieldErrors, fields);
        setFieldErrors(byField);
        setError(general);
        focusInvalidControl(form);
      } else setError(cause instanceof Error ? cause.message : t("propertyEnquiryFailed"));
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  function fieldError(field: (typeof fields)[number]) {
    return fieldErrors[field] && <small className={styles.enquiryFieldError} id={formId + "-" + field} role="alert">{fieldErrors[field]}</small>;
  }

  const revealed = phone;
  const canViewContact = Boolean(masked || advertiser?.phone) && (!revealed||row) && (canEnquire || signedIn) && (!inline || !submitted);
  const number = revealed && <a className={advertiser ? styles.profilePhone : styles.contactNumber} href={"tel:" + revealed} aria-label={t("callListingContact") + " " + revealed}><Phone size={17} aria-hidden="true" /><bdi>{revealed}</bdi></a>;
  const chat = advertiser?.whatsapp && whatsapp && <a className={styles.profileWhatsapp} href={"https://wa.me/" + whatsapp.replace(/\D/g,"")} target="_blank" rel="noopener noreferrer"><MessageCircle size={17} />Open WhatsApp</a>;
  const actions = <div className={advertiser ? styles.profileActions : styles.contactActions}>
    {canViewContact && <MuiButton type="button" className={`${styles.secondaryButton}${row ? ` ${styles.viewNumber}` : ""}`}
      aria-controls={inline && !loading ? formId : undefined} aria-haspopup={!inline ? "dialog" : undefined}
      disabled={checking || loading || sending} onClick={() => void loadNumber()}>
      {(inline || advertiser) && <Eye size={17} aria-hidden="true" />}{row && !advertiser && <Phone size={15} aria-hidden="true" />}
      {advertiser && masked && <bdi>{masked}</bdi>}
      {checking ? t("loadingListingNumber") : row ? t("viewListingNumber") : labels("viewContact")}
    </MuiButton>}
    {advertiser?.whatsapp && !whatsapp && canEnquire && <MuiButton type="button" className={styles.whatsappButton}
      disabled={checking || loading || sending} onClick={() => void loadNumber("whatsapp")}><MessageCircle size={16} />WhatsApp</MuiButton>}
    {!inline && canEnquire && <MuiButton type="button" className={`${styles.primaryButton} ${styles.contactListing}`} aria-haspopup="dialog" onClick={()=>openForm()}>
      <MessageCircle size={16} aria-hidden="true" />{triggerLabel || ((directInquiryTitle || advertiser) ? "Send enquiry" : t("contactListing"))}
    </MuiButton>}
  </div>;
  const form = (inline || open) && <form ref={formRef} className={styles.enquiryForm} id={formId} noValidate aria-busy={sending}
    onSubmit={sendEnquiry} onChange={(event) => clearChangedField(event, setFieldErrors)}>
    <label>
      <span>{t("fullName")}</span>
      <MaterialInput {...fieldAttributes(formId, "fullName", fieldErrors.fullName)} required autoComplete="name" maxLength={100}
        defaultValue={inlineDraft.current.fullName??fullName} disabled={sending} />
      {fieldError("fullName")}
    </label>
    <label><span>{t("email")}</span>
      <MaterialInput {...fieldAttributes(formId, "email", fieldErrors.email)} type="email" autoComplete="email" defaultValue={inlineDraft.current.email??email} disabled={sending} />
      {fieldError("email")}
    </label>
    <div className={styles.enquiryPhone}>
      <label htmlFor={formId + "-phone-input"}>{t("enquiryMobileNumber")}</label>
      <PhoneInput {...fieldAttributes(formId, "phone", fieldErrors.phone)} name="phone" id={formId + "-phone-input"}
        required defaultValue={inlineDraft.current.phone??profilePhone} disabled={sending} />
      {fieldError("phone")}
    </div>
    {!photos && !directInquiryTitle && <label><span>Message (optional)</span>
      <MaterialTextarea {...fieldAttributes(formId, "message", fieldErrors.message)} rows={3} maxLength={1000}
        placeholder="Tell us what you would like to know" defaultValue={inlineDraft.current.message} disabled={sending} />
      {fieldError("message")}
    </label>}
    {!signedIn && <label>
      <span>{labels("visitorType")}</span>
      <MaterialSelect {...fieldAttributes(formId, "visitorType", fieldErrors.visitorType)} defaultValue="" required disabled={sending}>
        <VisitorOptions />
      </MaterialSelect>
      {fieldError("visitorType")}
    </label>}
    {directInquiryTitle ? <>
      {professionalContact&&!revealAfterEnquiry.current&&(professionalServices.length>0||professionalServiceId)&&<label><span>Service requested</span><MaterialSelect name="professionalServiceId" aria-label="Service requested" defaultValue={professionalServiceId??""} disabled={sending}><option value="">Primary service / general enquiry</option>{professionalServices.map(service=><option key={service.id} value={service.id}>{service.name}</option>)}</MaterialSelect>{serviceError&&<small role="alert">Could not load additional services. You can send a general enquiry.</small>}</label>}
      <label><span>Message</span>
        <MaterialTextarea {...fieldAttributes(formId, "message", fieldErrors.message)} required maxLength={1000} rows={4} placeholder={materialTitle ? "Tell the vendor the quantity, delivery location and when you need this material" : workerTitle?"Describe the work, location and when you need help":"Describe the service you need"} disabled={sending}/>
        {fieldError("message")}
      </label>
      <label className={styles.enquiryConsent}>
        <input {...fieldAttributes(formId, "consentAccepted", fieldErrors.consentAccepted)} type="checkbox" required disabled={sending}/>
        <span>{materialTitle ? "Share my contact details and request with this material vendor." : workerTitle?"Share my contact details and message with this skilled worker.":"Share my contact details and message with this professional."}</span>
      </label>
      {fieldError("consentAccepted")}
    </> : <small>{labels("sharing")}</small>}
    <MuiButton variant="contained" type="submit" className={styles.primaryButton} disabled={sending || loading}>
      <Send size={16} aria-hidden="true" />{sending ? t("saving") : directInquiryTitle ? "Send enquiry" : photos ? "Send photo request" : t("sendPropertyEnquiry")}
    </MuiButton>
    {error && <p className={styles.enquiryError} role="alert">{error}</p>}
  </form>;

  const confirmation = <div className={styles.photoConfirmation} role="status">
    <CheckCircle2 size={26} aria-hidden="true" />
    {chat}
    {number ? <><p>Please contact the {contactRole || "listing contact"} at this number{photos ? ` for ${subject} photos` : ""}.</p>{number}</>
      : <p>{materialTitle ? "The material vendor can reply using the contact details you provided." : directInquiryTitle ? `${directInquiryTitle} can reply using the contact details you provided.` : "The advertiser can reply using the contact details you provided."}</p>}
  </div>;
  return <div className={renderActions?actionsClassName:iconOnly?styles.iconContact:photos ? styles.photoRequestArea : row ? styles.rowContact : styles.propertyContact}>
    {renderActions?renderActions({enquire:()=>{revealAfterEnquiry.current=false;setSubmitted(false);openForm(true);},reveal:channel=>void loadNumber(channel),busy:checking||loading||sending,canEnquire}):iconOnly?<button type="button" className={triggerClassName} aria-label={triggerLabel||"View advertiser contact details"} aria-haspopup="dialog" disabled={checking||loading} onClick={()=>void loadNumber()}>{checking?<LoaderCircle size={17} className={styles.contactSpinner}/>:<Phone size={18}/>}</button>:inline ? <>
      <section className={styles.surface+" "+styles.propertyContactAside}>{profileCard}<div className={styles.phoneSummary}>
        {number || (masked
          ? <p className={styles.contactNumber}><Phone size={17} aria-hidden="true" /><bdi>{masked.replaceAll("•", "*")}</bdi></p>
          : <p className={styles.noContactNumber}>{labels("noNumber")}</p>)}
        {canViewContact && actions}
        {signedIn&&canViewContact&&!phone&&<small>Your name and mobile number will be shared with this contact.</small>}
      </div>
      {notice && <small role="status">{notice}</small>}
      </section>
      {canEnquire && <section className={styles.surface+" "+styles.inlineEnquiry} aria-labelledby={formId + "-heading"}>
        <h3 id={formId + "-heading"}>{t("enquireAboutProperty")}</h3>
        {loading && !sending ? <p role="status">{t("checkingListingAccount")}</p>
          : submitted ? <p className={styles.enquirySuccess} role="status"><CheckCircle2 size={18} aria-hidden="true" />{t("propertyEnquirySent")}</p>
            : open?<div aria-hidden="true" style={{height:inlineFormHeight.current}}/>:form}
      </section>}
    </> : photos ? (canEnquire ? <button type="button" className={styles.photoRequestButton} aria-haspopup="dialog" onClick={()=>openForm()}>
      <Images size={20} aria-hidden="true" />Request photos
    </button> : <span>Photos unavailable</span>) : <>
      {!row&&number}{chat}

      {actions}
      {!row&&signedIn&&canViewContact&&!phone&&<small>Your name and mobile number will be shared with this contact.</small>}
      {!open && notice && <small role="status">{notice}</small>}
    </>}
    {open && <dialog ref={dialog} className={styles.enquiryDialog} aria-label={enquiryTitle}
      onClose={() => {rememberInlineDraft();setOpen(false);if(!contactHandoff.current)refreshVerifiedSession();}} onCancel={(event) => {if (sending) event.preventDefault();}}
      onClick={(event) => {if (!sending && event.target === event.currentTarget) dialog.current?.close();}}>
      <div className={styles.enquiryPanel}>
        <header className={styles.enquiryHeading}>
          <h3>{submitted ? successTitle : advertiser ? "Contact advertiser" : enquiryTitle}</h3>
          <button type="button" className={styles.enquiryClose} aria-label={t("close")} disabled={sending} onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
        </header>
        {submitted ? confirmation : form}
      </div>
    </dialog>}
    {mobile.dialog}
    {contactOpen&&<AdvertiserContactDialog id={id} locale={locale} channel={contactChannel} details={disclosure} loading={checking} error={notice} onRetry={()=>void loadNumber(contactChannel)} onClose={()=>{setContactOpen(false);contactHandoff.current=false;refreshVerifiedSession();}} onFeedback={contactFeedback=>setDisclosure(current=>({...current,contactFeedback}))} onEnquire={canEnquire?()=>{setContactOpen(false);setSubmitted(false);openForm(true);}:undefined}/>}
  </div>;
}

