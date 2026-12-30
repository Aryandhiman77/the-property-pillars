"use client";

import {MaterialInput, MaterialSelect} from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";

import {useEffect, useId, useRef, useState, type FormEvent} from "react";
import {Smartphone, X} from "lucide-react";
import {leadVisitorLabels, leadVisitorTypes, normalizeContactPhone, type LeadVisitorType} from "@the-property-pillar/contracts";
import {PhoneInput, formPhone} from "@/components/ui/phone-input";
import {apiRequest} from "@/lib/api/client";
import {verificationErrors} from "./verification-errors";
import {Button} from "@/components/ui/button";
import {AccountCompletionDialog, type CompletionRole, type MobileOnboarding} from "./account-completion-dialog";
import {AuthSurface} from "./auth-surface";
import {MobileCodeInput} from "./mobile-code-input";
import {useResendTimer} from "./use-resend-timer";
import {GoogleSignInButton} from "./google-sign-in";
import styles from "./mobile-auth.module.css";

export type MobileIdentity = {phone: string; fullName: string; visitorType: LeadVisitorType};
type Prompt = {requireEmail?:boolean; scope?: string; requestId?: string; identity?: Partial<MobileIdentity>; roles?: CompletionRole[]; mode?: "register" | "sign-in" | "profile"; close: (result: MobileIdentity | true | null) => void};
type Challenge = {challengeId: string; developmentCode?: string; expiresIn: number; resendAfterSeconds: number};

export function VisitorOptions() {
  return <><option value="">Select an option</option>{leadVisitorTypes.map((key) => <option key={key} value={key}>{leadVisitorLabels[key]}</option>)}</>;
}

export function MobileDialog({scope, requestId, identity, roles = [], mode = "register", close, requireEmail = false, page=false}: Prompt & {page?:boolean}) {
  const formId = useId();

  const running = useRef(false);
  const [working, setWorking] = useState(false);
  const [challenge, setChallenge] = useState<Challenge>();
  const {seconds: cooldown, start: setCooldown} = useResendTimer();
  const [profile, setProfile] = useState<Partial<MobileIdentity>>(identity ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [onboarding, setOnboarding] = useState<MobileOnboarding>();
  const register = mode === "register";
  const collected = Boolean(identity?.phone && identity.fullName && identity.visitorType);

  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setWorking(true); setMessage(""); setErrors({});
    try {await action();}
    catch (failure) {
      const result = verificationErrors(failure, challenge ? ["code"] : ["phone","fullName","visitorType"]);
      setErrors(result.fields);
      setMessage(result.message);
    } finally {running.current = false; setWorking(false);}
  }

  async function send(next: Partial<MobileIdentity>) {
    const invalid: Record<string, string> = {};
    const phone = normalizeContactPhone(next.phone ?? "");
    if (!phone?.startsWith("+")) invalid.phone = "Enter your mobile number with country code.";
    if (register && (next.fullName?.trim().length ?? 0) < 2) invalid.fullName = "Enter your full name.";
    if (register && !next.visitorType) invalid.visitorType = "Choose an option.";
    if (Object.keys(invalid).length) {setErrors(invalid); return;}
    setProfile({...next, phone});
    await perform(async () => {
      const result = await apiRequest<Challenge>("/auth/mobile/start", {method: "POST", body: {
        phone, ...(register ? {registration: {fullName: next.fullName, visitorType: next.visitorType, scope, requestId}} : {}),
        ...(mode === "profile" ? {profile: true} : {}),
      }});
      setChallenge(result);
      setCooldown(result.resendAfterSeconds);
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!challenge) {
      void send(collected ? profile : {...profile, phone: formPhone(values) || profile.phone,
        ...(register ? {fullName: String(values.get("fullName") ?? profile.fullName ?? "").trim(), visitorType: String(values.get("visitorType") ?? "") as LeadVisitorType} : {})});
      return;
    }
    if (!/^\d{6}$/.test(String(values.get("code") ?? ""))) {
      setErrors({code: "Enter the six-digit verification code."});
      return;
    }
    void perform(async () => {
      const result = await apiRequest<{onboarding?: MobileOnboarding}>("/auth/mobile/verify", {method: "POST", body: {challengeId: challenge.challengeId, code: values.get("code")}});
      if (result.onboarding) setOnboarding(result.onboarding);
      else close(register ? profile as MobileIdentity : true);
    });
  }
  if (onboarding) return <AccountCompletionDialog page={page} requireEmail={requireEmail} info={{...onboarding,fullName:onboarding.fullName||profile.fullName}} roles={roles} onDismiss={() => close(null)} finish={() => close(true)} restart={() => {
    setChallenge(undefined);
    setOnboarding(undefined);
    setErrors({});
    setMessage("");
  }} />;
  const errorId = (field: string) => errors[field] ? `${formId}-${field}-error` : undefined;
  const fieldError = (field: string) => errors[field] && <small role="alert" id={errorId(field)}>{errors[field]}</small>;
  return <AuthSurface page={page} title={formId+"-title"} dismiss={()=>{if (!working) close(null);}}>
    <form onSubmit={submit} className={styles.form} noValidate aria-busy={working}>
      <header>
        <span className={styles.icon}><Smartphone size={20} aria-hidden="true" /></span>
        <div><h2 id={`${formId}-title`}>{mode === "profile" ? "Verify your mobile number" : page ? "Sign up or sign in" : mode === "sign-in" ? "Continue with mobile" : "Verify your mobile number"}</h2>
          {!challenge && !collected && <p>{mode === "sign-in" ? "Verify your number to sign in or create an account." : "We’ll send a six-digit verification code."}</p>}
        </div>
        {!page && <MuiButton type="button" disabled={working} aria-label="Close mobile verification" onClick={() => close(null)}><X size={19} aria-hidden="true" /></MuiButton>}
      </header>
      {message && <small role="alert">{message}</small>}
      {!challenge ? <>
        {register && !collected && <label>Full name<MaterialInput name="fullName" autoComplete="name" defaultValue={profile.fullName} aria-invalid={!!errors.fullName} aria-describedby={errorId("fullName")} maxLength={100} />{fieldError("fullName")}</label>}
        {collected ? <p>Send a verification code to <bdi>{profile.phone}</bdi>.</p> :
          <div className={styles.phoneField}>
            <label htmlFor={`${formId}-phone`}>Mobile number</label>
            <PhoneInput id={`${formId}-phone`} className={styles.input} name="phone" placeholder="Enter mobile number" defaultValue={profile.phone}
              autoFocus={!register} required disabled={working} aria-invalid={!!errors.phone} aria-describedby={errorId("phone")}
              onChange={phone=>{setProfile(current=>({...current,phone}));setErrors(current=>({...current,phone:""}));setMessage("");}}/>
            {fieldError("phone")}
          </div>}
        {register && !collected && <label>Which best describes you?<MaterialSelect name="visitorType" defaultValue={profile.visitorType ?? ""} aria-invalid={!!errors.visitorType} aria-describedby={errorId("visitorType")}><VisitorOptions /></MaterialSelect>{fieldError("visitorType")}</label>}
        {collected && <>{fieldError("phone")}{fieldError("fullName")}{fieldError("visitorType")}</>}
      </> : <>
        <p>Enter the six-digit code for <bdi>{profile.phone}</bdi>.</p>
        {challenge.developmentCode && <p className={styles.code} role="status">Development code <strong>{challenge.developmentCode}</strong></p>}
        <label>Verification code<MobileCodeInput key={challenge.challengeId} invalid={!!errors.code} describedBy={errorId("code")}/>{fieldError("code")}</label>
        <div className={styles.actions}>
          <MuiButton type="button" disabled={working} onClick={() => {setChallenge(undefined); setErrors({}); setMessage("");}}>{mode==="profile"?"Edit mobile number":"Back"}</MuiButton>
          <MuiButton type="button" disabled={working || cooldown > 0} onClick={() => void send(profile)}>{cooldown ? `Resend in ${cooldown}s` : "Resend code"}</MuiButton>
        </div>
      </>}
      {mode === "profile" && <MuiButton type="button" disabled={working} onClick={() => close(null)}>Skip for now</MuiButton>}
      <Button className={styles.submit} type="submit" disabled={working}>{working ? "Please wait…" : challenge ? "Verify and continue" : "Send verification code"}</Button>
      {mode!=="profile"&&<GoogleSignInButton disabled={working}/>}
    </form>
  </AuthSurface>;
}

export function useMobilePrompt() {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const active = useRef<Prompt | null>(null);
  useEffect(() => () => {active.current?.close(null);}, []);
  function verify(options: Omit<Prompt, "close">) {
    return new Promise<MobileIdentity | true | null>((resolve) => {
      if (active.current) {resolve(null); return;}
      const request: Prompt = {...options, close: (result) => {active.current = null; setPrompt(null); resolve(result);}};
      active.current = request;
      setPrompt(request);
    });
  }
  return {verify, dialog: prompt && <MobileDialog {...prompt} />};
}
