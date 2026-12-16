"use client";

import {requestId as createRequestId} from "@/lib/request-id";
import {useEffect, useRef, useState, type FormEvent} from "react";
import {Flag, X} from "lucide-react";
import CircularProgress from "@mui/material/CircularProgress";
import {propertyReportReasons, type PropertyReportReason} from "@the-property-pillar/contracts";
import toast from "react-hot-toast";
import {apiRequest} from "@/lib/api/client";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import styles from "./report-problem.module.css";

export function PropertyReport({id}: {id: string}) {
  return <ReportProblem target="properties" id={id}/>;
}

export function ReportProblem({target = "site", id, title, label = "Report a problem", autoOpen = false, link = false}: {
  target?: "site" | "properties" | "advertisers" | "jobs" | "materials" | "professionals" | "workers";
  id?: string; title?: string; label?: string; autoOpen?: boolean; link?: boolean;
}) {
  const auth = useMarketplaceAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef("");
  const pending = useRef(false);
  const [open, setOpen] = useState(autoOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState<PropertyReportReason>();
  useEffect(() => {
    if (open && !dialog.current?.open) {
      requestId.current ||= createRequestId();
      dialog.current?.showModal();
    }
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !reason) return;
    const details = String(new FormData(event.currentTarget).get("details") ?? "").trim();
    if (reason === "OTHER" && details.length < 3) {setError("Please describe the issue."); return;}
    setError(""); pending.current = true; setBusy(true);
    try {
      const result = await apiRequest<{exists:boolean}>(target === "properties" && id ? "/public/properties/" + encodeURIComponent(id) + "/reports" : "/public/reports", {
        method:"POST", body:{reason, details, requestId:requestId.current, ...(target !== "properties" ? {target, ...(id ? {id} : {})} : {})},
      });
      toast.success(result.exists ? "This report has already been received." : "Report sent to the admin team.");
      dialog.current?.close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not send report. Please retry.");
    } finally {pending.current = false; setBusy(false);}
  }
  if (auth?.session?.role === "ADMIN") return null;
  return <div className={styles.action}>
    <button type="button" className={link ? styles.link : styles.trigger} aria-haspopup="dialog" onClick={() => {
      requestId.current = createRequestId(); setReason(undefined); setError(""); setOpen(true);
    }}>{!link && <Flag size={15} aria-hidden="true"/>}{label}</button>
    {open && <dialog ref={dialog} className={styles.dialog} aria-label="Report a problem"
      onCancel={event => {if (pending.current) event.preventDefault();}} onClose={() => setOpen(false)}>
      <div className={styles.panel}>
        <header className={styles.heading}><h2>Report a problem</h2><button type="button" className={styles.close} disabled={busy} aria-label="Close report" onClick={() => dialog.current?.close()}><X size={20}/></button></header>
        {title && <p className={styles.subject}>{title}</p>}
        <form className={styles.form} onSubmit={submit}>
          <fieldset className={styles.reasons} disabled={busy}><legend>Reason for reporting <span aria-hidden="true">*</span></legend>
            {Object.entries(propertyReportReasons).map(([key,label]) => <label key={key}>
              <input type="radio" name="reason" required checked={key === reason} onChange={() => setReason(key as PropertyReportReason)}/><span>{label}</span>
            </label>)}
          </fieldset>
          <label>Details{reason !== "OTHER" ? " (optional)" : " *"}<textarea name="details" rows={4} maxLength={2000} required={reason === "OTHER"} minLength={reason === "OTHER" ? 3 : undefined} placeholder="Tell us what is incorrect or concerning about this page" disabled={busy}/></label>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <button type="submit" className={styles.submit} disabled={busy} aria-busy={busy}>
            {busy && <CircularProgress size={16} color="inherit"/>}{busy ? "Sending report…" : "Report"}
          </button>
        </form>
      </div>
    </dialog>}
  </div>;
}
