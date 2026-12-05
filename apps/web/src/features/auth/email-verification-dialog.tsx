"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import MuiButton from "@mui/material/Button";
import { MailCheck, X } from "lucide-react";
import { MaterialInput } from "@/components/ui/material-fields";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { AuthSurface } from "./auth-surface";
import { MobileCodeInput } from "./mobile-code-input";
import { useResendTimer } from "./use-resend-timer";
import styles from "./mobile-auth.module.css";

export function EmailVerificationDialog({
  email,
  onEmailChange,
  onVerified,
  onDismiss,
  onSessionExpired,
}: {
  email: string;
  onEmailChange: (email: string) => void;
  onVerified: () => Promise<void>;
  onDismiss: () => void;
  onSessionExpired: () => Promise<void>;
}) {
  const id = useId();
  const running = useRef(false);
  const [address, setAddress] = useState(email);
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [developmentCode, setDevelopmentCode] = useState<string>();
  const [working, setWorking] = useState(false);
  const [verified, setVerified] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [generation, setGeneration] = useState(0);
  const { seconds, start } = useResendTimer();

  function dismiss() {
    if (!running.current) onDismiss();
  }
  async function perform(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    setErrors({});
    setMessage("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      if (failure instanceof ApiClientError && failure.status === 401) {
        onDismiss();
        await onSessionExpired();
      } else if (
        failure instanceof ApiClientError &&
        Object.keys(failure.fieldErrors).length
      ) {
        const fields = Object.fromEntries(
          Object.entries(failure.fieldErrors).filter(([key]) =>
            ["email", "code"].includes(key),
          ),
        );
        setErrors(fields);
        if (!Object.keys(fields).length) setMessage(failure.message);
      } else
        setMessage(
          failure instanceof Error
            ? failure.message
            : "Email verification could not be completed. Please try again.",
        );
    } finally {
      running.current = false;
      setWorking(false);
    }
  }
  async function send(resend = false) {
    const value = resend ? sentTo : address.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) {
      setErrors({ email: "Enter a valid email address." });
      return;
    }
    await perform(async () => {
      const result = await apiRequest<{
        developmentCode?: string;
        resendAfterSeconds?: number;
      }>("/account/email/code", { method: "POST", body: { email: value } });
      setSentTo(value);
      setCode("");
      setErrors({});
      setDevelopmentCode(result.developmentCode);
      setGeneration((n) => n + 1);
      start(result.resendAfterSeconds ?? 0);
      onEmailChange(value);
      setNotice(
        resend
          ? "A new verification code was sent."
          : "Email verification code sent.",
      );
    });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sentTo) {
      void send();
      return;
    }
    if (!verified && !/^\d{6}$/.test(code)) {
      setErrors({ code: "Enter the six-digit verification code." });
      return;
    }
    void perform(async () => {
      if (!verified) {
        await apiRequest("/account/email/verify", {
          method: "POST",
          body: { code },
        });
        setVerified(true);
      }
      // Retrying a failed profile refresh must not submit a consumed OTP again.
      await onVerified();
    });
  }
  const fieldError = (field: string) =>
    errors[field] && (
      <small id={`${id}-${field}-error`} role="alert">
        {errors[field]}
      </small>
    );
  return (
    <AuthSurface
      title={`${id}-title`}
      description={`${id}-intro`}
      dismiss={dismiss}
    >
      <form
        className={styles.form}
        onSubmit={submit}
        noValidate
        aria-busy={working}
      >
        <header>
          <span className={styles.icon}>
            <MailCheck size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 id={`${id}-title`}>Verify your email address</h2>
            <p id={`${id}-intro`}>
              {verified ? (
                "Your email is verified. Continue to refresh your account."
              ) : sentTo ? (
                <>
                  Enter the six-digit code sent to <bdi>{sentTo}</bdi>.
                </>
              ) : (
                "We’ll send a six-digit verification code to your email."
              )}
            </p>
          </div>
          <MuiButton
            type="button"
            aria-label="Close email verification"
            disabled={working}
            onClick={dismiss}
          >
            <X size={19} aria-hidden="true" />
          </MuiButton>
        </header>
        {!sentTo ? (
          <div>
            <label>
              Email address
              <MaterialInput
                name="email"
                type="email"
                autoComplete="email"
                autoFocus
                required
                maxLength={254}
                value={address}
                placeholder="Enter your email address"
                disabled={working}
                aria-invalid={!!errors.email}
                aria-describedby={
                  errors.email ? `${id}-email-error` : undefined
                }
                onChange={(event) => {
                  setAddress(event.target.value);
                  setErrors({});
                }}
              />
            </label>
            {fieldError("email")}
          </div>
        ) : (
          !verified && (
            <>
              {developmentCode && (
                <p className={styles.code} role="status">
                  Development code <strong>{developmentCode}</strong>
                </p>
              )}
              <fieldset className={styles.emailCodeField} disabled={working}>
                <label>
                  Email verification code
                  <MobileCodeInput
                    key={generation}
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      setErrors({});
                    }}
                    invalid={!!errors.code}
                    describedBy={errors.code ? `${id}-code-error` : undefined}
                  />
                </label>
                {fieldError("code")}
              </fieldset>
              <div className={styles.actions}>
                <MuiButton
                  type="button"
                  disabled={working}
                  onClick={() => {
                    setSentTo("");
                    setCode("");
                    setDevelopmentCode(undefined);
                    setErrors({});
                    setMessage("");
                    setNotice("");
                  }}
                >
                  Edit email
                </MuiButton>
                <MuiButton
                  type="button"
                  disabled={working || seconds > 0}
                  onClick={() => void send(true)}
                >
                  {seconds ? `Resend in ${seconds}s` : "Resend code"}
                </MuiButton>
              </div>
            </>
          )
        )}
        {message && <small role="alert">{message}</small>}
        {notice && (
          <p className={styles.completionNotice} role="status">
            {notice}
          </p>
        )}
        <MuiButton
          variant="contained"
          className={styles.submit}
          type="submit"
          disabled={working}
        >
          {working
            ? "Please wait…"
            : verified
              ? "Continue"
              : sentTo
                ? "Confirm email code"
                : "Send verification code"}
        </MuiButton>
      </form>
    </AuthSurface>
  );
}
