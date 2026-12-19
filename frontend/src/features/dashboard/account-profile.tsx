"use client";

import {MaterialInput, MaterialTextarea} from "@/components/ui/material-fields";
import {useAccountStep} from "@/features/profiles/account-step";
import {WhatsappPreference} from "@/features/profiles/whatsapp-preference";
import MuiButton from "@mui/material/Button";

import {Camera, CircleAlert, KeyRound, LoaderCircle, Save, ShieldCheck, Smartphone} from "lucide-react";
import {useEffect, useId, useState, type FormEvent} from "react";
import {useTranslations} from "next-intl";
import toast from "react-hot-toast";
import {parsePhoneNumberFromString} from "libphonenumber-js/min";
import {ApiClientError, apiRequest} from "@/lib/api/client";
import {focusInvalidControl, splitFieldErrors} from "@/lib/form-validation";
import {ImageUpload} from "./image-upload";
import {useMediaDrafts} from "./media-drafts";
import {UploadProgress} from "./upload-progress";
import {PhoneInput} from "@/components/ui/phone-input";
import {LoadingRows} from "@/components/ui/loading-skeleton";
import {useMobilePrompt} from "@/features/auth/mobile-auth";
import {EmailVerificationDialog} from "@/features/auth/email-verification-dialog";
import styles from "./dashboard.module.css";
import profileStyles from "@/features/profiles/profiles.module.css";
import {MyAddresses} from "@/features/addresses/address-book";


type Profile = {
  fullName: string;
  email: string | null;
  emailVerifiedAt: string | null;
  phone: string | null;
  phoneVerifiedAt: string | null;
  role: string;
  aboutMe: string | null;
  location: string | null;
  logoUrl: string | null;
};

type ProfileProps = {
  onSaved: (profile: Pick<Profile, "fullName" | "logoUrl">) => void;
  onSessionExpired: () => Promise<void>;
};

function profileDraft({fullName, aboutMe, location, logoUrl, phone}: Profile) {
  return {fullName, aboutMe: aboutMe ?? "", location: location ?? "", logoUrl: logoUrl ?? "", phone: phone ?? ""};
}

function inputState(errors: Record<string, string>, id: string, name: string) {
  return {name, "aria-invalid": Boolean(errors[name]) || undefined, "aria-describedby": errors[name] ? `${id}-${name}` : undefined};
}

function FieldError({id, message}: {id: string; message?: string}) {
  return message ? <small className={styles.fieldError} id={id} role="alert">{message}</small> : null;
}

function failure(error: unknown, names: string[]) {
  const {fields, general} = splitFieldErrors(error instanceof ApiClientError ? error.fieldErrors : {}, names);
  const message = error instanceof ApiClientError ? error.message : "Something went wrong. Please try again.";
  return {fields, message: general || (Object.keys(fields).length ? "" : message)};
}

function ProfileDetails({profile, onSaved, onSessionExpired}: Pick<ProfileProps, "onSessionExpired"> & {profile: Profile; onSaved: (profile: Profile) => void}) {
  const step=useAccountStep();
  const [draft, setDraft] = useState(() => profileDraft(profile));
  const [saving, setSaving] = useState(false);
  const mobile = useMobilePrompt();
  const [emailAddress,setEmailAddress]=useState(profile.email??"");
  const [emailVerificationOpen, setEmailVerificationOpen] = useState(false);
  const [needsReverification, setNeedsReverification] = useState(false);
  const media = useMediaDrafts();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const id = useId();
  const location = draft.location;
  const before = profileDraft(profile);
  const values = {...draft, fullName: draft.fullName.trim(), aboutMe: draft.aboutMe.trim(), location: location.trim()};
  const changes = Object.fromEntries(Object.entries(values)
    .filter(([key, value]) => value !== before[key as keyof typeof before])
    .map(([key, value]) => [key, value || null]));
  const accountDirty=Object.keys(changes).length>0;
  const worker=profile.role==="BLUE_COLLAR_WORKER";
  const fieldErrors:Record<string,string>={
    ...(worker&&draft.fullName.trim().length<2?{fullName:"Enter your full name."}:{}),
    ...(worker&&!draft.phone.trim()?{phone:"Add your mobile number."}:{}),
    ...Object.fromEntries(Object.entries(errors).filter(([,message])=>Boolean(message))),
  };
  const missingAddress=worker&&Boolean(step?.missingRequired?.includes("My addresses"));
  const reportAccountDirty=step?.accountDirtyChanged;
  useEffect(()=>{
    reportAccountDirty?.(accountDirty);
    return ()=>reportAccountDirty?.(false);
  },[accountDirty,reportAccountDirty]);

  function update(name: keyof typeof draft, value: string) {
    setDraft((current) => ({...current, [name]: value}));
    setErrors((current) => ({...current, [name]: ""}));
  }

  async function verifyNumber() {
    if (!await mobile.verify({mode: "profile", identity: {phone: draft.phone}})) return;
    try {
      const saved = await apiRequest<Profile>("/account/profile");
      setDraft((current) => ({...current, phone: saved.phone ?? ""}));
      setErrors((current) => ({...current, phone: ""}));
      if(step?.whatsapp?.sameAsMobile&&saved.phone)step.whatsapp.change(saved.phone);
      onSaved(saved);
      toast.success("Mobile number verified.");
      requestAnimationFrame(()=>document.getElementById("account-whatsapp-preference")?.scrollIntoView({block:"center",behavior:"smooth"}));
    } catch (failure) {setError(failure instanceof Error ? failure.message : "Could not refresh your profile.");}
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (saving) return;
    setError("");
    const invalid:Record<string,string>={};
    if (values.fullName.length < 2) invalid.fullName="Enter at least 2 characters.";
    if (profile.role === "PROFESSIONAL" && !values.logoUrl) invalid.logoUrl="Upload your account photo for your public professional card.";
    if (profile.role === "PROFESSIONAL" && !values.phone) invalid.phone="Enter your mobile number.";
    if (values.phone && changes.phone && !parsePhoneNumberFromString(values.phone, {extract: false})?.isValid()) {
      invalid.phone="Enter a valid mobile number for the selected country.";
    }
    if(step?.whatsapp?.sameAsMobile&&!step.whatsapp.number){
      invalid.whatsapp="Enter a WhatsApp number or choose No.";
    }
    if(Object.keys(invalid).length){
      setErrors(invalid);
      focusInvalidControl(form,{block:"center",behavior:"smooth"});
      return;
    }
    setErrors({});
    setSaving(true);
    step?.setBusy(true);
    try {
      if(step)await step.save();
      const saved = Object.keys(changes).length ? await media.save(changes, (body) => apiRequest<Profile>("/account/profile", {method: "PATCH", body})) : profile;
      if (changes.phone !== undefined && profile.phoneVerifiedAt) setNeedsReverification(true);
      media.reset();
      setDraft(profileDraft(saved));
      onSaved(saved);
      toast.success("Profile saved.");
      if((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value")==="continue")step?.continued();
    } catch (requestError) {
      if (requestError instanceof ApiClientError && requestError.status === 401) {
        await onSessionExpired();
        return;
      }
      const result = failure(requestError, ["fullName", "logoUrl", "location", "aboutMe", "phone"]);
      setErrors(result.fields);
      setError(result.message);
      focusInvalidControl(form,{block:"center",behavior:"smooth"});
    } finally {
      setSaving(false);
      step?.setBusy(false);
    }
  }

  return <section className={styles.panel} data-account-role={profile.role} aria-labelledby={`${id}-title`}>
    <div className={styles.panelHeader}><h2 id={`${id}-title`}>Personal info</h2></div>
    <form onSubmit={save} noValidate aria-busy={saving}>
      <fieldset className={styles.profileForm} disabled={saving||step?.busy}>
        {error && <p className={`${styles.formError} ${styles.wideField}`} role="alert">{error}</p>}
        <div className={`${styles.field} ${styles.wideField}`} id="account-field-logoUrl">
          {profile.role === "PROFESSIONAL" && <strong>Account photo <span aria-label="required">*</span></strong>}
          <div className={styles.accountMediaHeader} data-cover={step?.media?true:undefined}>
            {step?.media&&<div className={styles.accountCoverSlot}>{step.media}</div>}
            <div className={styles.accountMediaIdentity}>
            <div className={styles.accountLogoSlot}>
            <ImageUpload {...inputState(errors, id, "logoUrl")} purpose="account:logoUrl" label="Upload account photo" logoPicker maxFiles={1} placeholderSrc="/images/account-avatar-placeholder.svg"
              value={draft.logoUrl} onChange={(value) => update("logoUrl", value)} drafts={media} disabled={saving} />
            {profile.role==="BUYER"&&!draft.logoUrl&&<span className={styles.buyerInitials} aria-hidden="true">{draft.fullName.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase()}<small><Camera size={15}/></small></span>}
            </div><div className={styles.accountMediaName}><strong>{draft.fullName||"Your name"}</strong><span>{profile.role.replaceAll("_"," ").toLowerCase()}</span><small>{step?.media?'Drop or tap the cover and account logo to upload.':'Drop or tap the account photo to upload.'}</small></div>
            </div>
          </div>
          {profile.role==="BUYER"&&<><div className={styles.buyerCompletion}><strong>Required fields complete</strong><span>{step?.completion??0}%</span><progress max={100} value={step?.completion??0}/></div><nav className={styles.buyerTabs} aria-label="Profile sections">{[["Personal info","account-field-name"],["Preferences","buyer-preferences"],["Addresses","account-field-location"]].map(([title,target])=><button key={target} type="button" onClick={()=>document.getElementById(target)?.scrollIntoView({behavior:"smooth",block:"start"})}>{title}</button>)}</nav><h2>Personal info</h2></>}
          {profile.role!=="BUYER"&&step?.media&&<small>Cover: 1200 × 400 px recommended · Account logo: square image.</small>}
          <FieldError id={`${id}-logoUrl`} message={errors.logoUrl} />
        </div>
        <label className={styles.field} id="account-field-name">
          <span>Full name</span><MaterialInput {...inputState(fieldErrors, id, "fullName")} placeholder="Enter your full name" autoComplete="name" maxLength={100} required value={draft.fullName} onChange={(event) => update("fullName", event.target.value)} />
          <FieldError id={`${id}-fullName`} message={fieldErrors.fullName} />
        </label>
        <div className={styles.field} id="account-field-email"><label>Email address<MaterialInput name="email" type="email" value={emailAddress} placeholder="Enter your email" readOnly={Boolean(profile.emailVerifiedAt)} onChange={event=>setEmailAddress(event.target.value)} /></label>
          {profile.emailVerifiedAt ? <small>Verified email address</small> : <>
            <MuiButton className={styles.profileActionButton} disabled={saving} type="button" onClick={() => setEmailVerificationOpen(true)}><ShieldCheck size={15} aria-hidden="true"/>Verify email address</MuiButton>
          </>}
        </div>
        <div className={styles.field} id="account-field-phone"><label htmlFor={`${id}-phone-input`}>Mobile number</label>
          <PhoneInput {...inputState(fieldErrors, id, "phone")} name="phone" id={`${id}-phone-input`} value={draft.phone} placeholder="Mobile number" onChange={(value) => update("phone", value)} />
          <FieldError id={`${id}-phone`} message={fieldErrors.phone} />
          {(!profile.phoneVerifiedAt || draft.phone !== profile.phone) &&
            <MuiButton type="button" className={styles.profileActionButton} onClick={() => void verifyNumber()}><Smartphone size={15} aria-hidden="true"/>{needsReverification || (profile.phone && draft.phone !== profile.phone) ? "Reverify mobile number" : "Verify mobile number"}</MuiButton>}
          {profile.phoneVerifiedAt && draft.phone === profile.phone && <small>Verified mobile number</small>}
        </div>
        {step?.contactFields}
        {profile.role!=="BUYER"&&step?.whatsapp&&<div className={styles.wideField}><WhatsappPreference phone={draft.phone} verified={Boolean(profile.phoneVerifiedAt)&&draft.phone===profile.phone} error={errors.whatsapp} onChange={()=>setErrors(old=>({...old,whatsapp:""}))}/></div>}
        <label className={`${styles.field} ${styles.wideField}`} id="account-field-aboutMe">
          <span>{profile.role==="VENDOR"?"About business":"About me"}</span><MaterialTextarea {...inputState(errors, id, "aboutMe")} placeholder={profile.role==="BUYER"?"Tell us what you are looking for":profile.role==="VENDOR"?"Describe your business, materials supplied and experience":"Introduce yourself, your experience and the services you offer"} rows={4} maxLength={1000} value={draft.aboutMe} onChange={(event) => update("aboutMe", event.target.value)} />
          <FieldError id={`${id}-aboutMe`} message={errors.aboutMe} />
        </label>
        {profile.role==="BUYER"&&<div id="buyer-preferences" className={styles.wideField}><h2>Preferences</h2>{step?.whatsapp&&<WhatsappPreference phone={draft.phone} verified={Boolean(profile.phoneVerifiedAt)&&draft.phone===profile.phone}/>}</div>}
        {step && <div className={styles.wideField}>{step.afterAbout}</div>}
        <div className={`${styles.wideField} ${missingAddress?profileStyles.incompleteAddress:""}`} data-required-incomplete={missingAddress||undefined}><MyAddresses/>{missingAddress&&<small className={styles.fieldError}>Complete your address, postal code and map pin.</small>}</div>
        <div className={`${styles.wideField} ${styles.profileActions} ${step ? profileStyles.actions : ""}`}>
          <UploadProgress progress={media.progress} />
          <MuiButton variant="contained" className={step ? profileStyles.primary : styles.primaryButton} type="submit" disabled={saving || (!Object.keys(changes).length && !step?.dirty)}>
            {saving ? <LoaderCircle className={styles.spin} size={17} aria-hidden="true" /> : !step && <Save size={17} aria-hidden="true" />}{step ? "Save" : "Save profile"}
          </MuiButton>
          {step && step.canContinue!==false && <MuiButton variant="contained" type="submit" value="continue" disabled={saving}>Save &amp; Continue</MuiButton>}
        </div>
      </fieldset>
    </form>
    {mobile.dialog}
    {emailVerificationOpen && (
      <EmailVerificationDialog email={emailAddress} onEmailChange={setEmailAddress}
        onDismiss={() => setEmailVerificationOpen(false)} onSessionExpired={onSessionExpired}
        onVerified={async () => {
          const saved = await apiRequest<Profile>("/account/profile");
          onSaved(saved);
          setEmailVerificationOpen(false);
          toast.success("Email verified.");
        }}/>
    )}
  </section>;
}

const passwordLabels = {currentPassword: "Current password", newPassword: "New password", confirmNewPassword: "Confirm new password"} as const;
const emptyPasswords = {currentPassword: "", newPassword: "", confirmNewPassword: ""};

function PasswordForm({onSessionExpired}: Pick<ProfileProps, "onSessionExpired">) {
  const [form, setForm] = useState(emptyPasswords);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const id = useId();

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    if (saving) return;
    const issues: Record<string, string> = {};
    if (!form.currentPassword) issues.currentPassword = "Enter your current password.";
    if (form.newPassword.length < 10) issues.newPassword = "Use at least 10 characters.";
    else if (form.newPassword === form.currentPassword) issues.newPassword = "Choose a different password.";
    if (!form.confirmNewPassword) issues.confirmNewPassword = "Confirm your new password.";
    else if (form.confirmNewPassword !== form.newPassword) issues.confirmNewPassword = "Passwords do not match.";
    setErrors(issues);
    setError("");
    if (Object.keys(issues).length) {
      focusInvalidControl(element);
      return;
    }
    setSaving(true);
    try {
      await apiRequest("/account/password", {method: "POST", body: form});
      setForm(emptyPasswords);
      toast.success("Password changed. Other sessions were signed out.");
    } catch (requestError) {
      if (requestError instanceof ApiClientError && requestError.status === 401) {
        await onSessionExpired();
        return;
      }
      const result = failure(requestError, Object.keys(passwordLabels));
      setErrors(result.fields);
      setError(result.message);
      focusInvalidControl(element);
    } finally {
      setSaving(false);
    }
  }

  return <section className={styles.panel} aria-labelledby={`${id}-title`}>
    <div className={styles.panelHeader}><h2 id={`${id}-title`}>Change password</h2></div>
    <form onSubmit={change} noValidate aria-busy={saving}>
      <fieldset className={styles.passwordForm} disabled={saving}>
        {error && <p className={styles.formError} role="alert">{error}</p>}
        {(Object.keys(passwordLabels) as (keyof typeof passwordLabels)[]).map((name) => (
          <label className={styles.field} key={name}>
            <span>{passwordLabels[name]}</span>
            <MaterialInput {...inputState(errors, id, name)} autoComplete={name === "currentPassword" ? "current-password" : "new-password"} type="password" maxLength={128}
              value={form[name]} required onChange={(event) => {
                setForm((current) => ({...current, [name]: event.target.value}));
                setErrors((current) => ({...current, [name]: "", ...(name === "newPassword" ? {confirmNewPassword: ""} : {})}));
              }} />
            <FieldError id={`${id}-${name}`} message={errors[name]} />
            {name === "newPassword" && !errors[name] && <small>Use at least 10 characters.</small>}
          </label>
        ))}
        <div className={styles.profileActions}>
          <MuiButton variant="contained" className={styles.primaryButton} type="submit" disabled={saving}>
            {saving ? <LoaderCircle className={styles.spin} size={17} aria-hidden="true" /> : <KeyRound size={17} aria-hidden="true" />}Change password
          </MuiButton>
        </div>
      </fieldset>
    </form>
  </section>;
}

export function AccountProfile({onSaved, onSessionExpired, embedded = false}: ProfileProps & {embedded?:boolean}) {
  const t = useTranslations("Site");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<Profile>("/account/profile", {signal: controller.signal})
      .then((data) => {if (!controller.signal.aborted) setProfile(data);})
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        if (requestError instanceof ApiClientError && requestError.status === 401) {
          void onSessionExpired();
          return;
        }
        setError(requestError instanceof ApiClientError ? requestError.message : "Your profile could not be loaded.");
      });
    return () => controller.abort();
  }, [attempt, onSessionExpired]);

  if (error) return <section className={styles.errorState} role="alert">
    <CircleAlert size={26} aria-hidden="true" /><div><h1>Profile unavailable</h1><p>{error}</p></div>
    <MuiButton className={styles.secondaryButton} type="button" onClick={() => {setError(""); setAttempt((current) => current + 1);}}>Try again</MuiButton>
  </section>;
  return <div className={styles.accountProfile}>
    {!embedded && <header className={styles.pageHeading}><div><h1>{t("profile")}</h1><p>Manage your profile and verified contact details.</p></div></header>}
    <div className={embedded ? styles.accountProfile : styles.profileLayout}>
      {profile ? <>
        <ProfileDetails profile={profile} onSessionExpired={onSessionExpired} onSaved={(saved) => {setProfile(saved); onSaved(saved);}} />
        {profile.role==="ADMIN" && <PasswordForm onSessionExpired={onSessionExpired} />}
      </> : <div className={styles.panel}><LoadingRows label="Loading profile" count={5} /></div>}
    </div>
  </div>;
}
