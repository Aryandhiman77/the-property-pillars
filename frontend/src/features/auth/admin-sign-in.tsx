"use client";

import {localePrefix,localeHome} from "@the-property-pillar/contracts";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect, useState, type FormEvent} from "react";
import {BrandLogo} from "@/components/layout/brand-logo";
import {apiRequest} from "@/lib/api/client";
import styles from "./auth-access.module.css";

export function AdminSignIn({locale}: {locale: string}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setReady(true), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await apiRequest("/auth/admin/sign-in", {
        method: "POST",
        body: {email: fields.get("email"), password: fields.get("password")},
      });
      router.replace(`${localePrefix(locale)}/dashboard`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.");
      setBusy(false);
    }
  }

  return <main className={`${styles.page} ${styles.adminPage}`}>
    <section className={styles.accessCard} aria-labelledby="admin-sign-in">
      <header className={styles.selectorHeader}>
        <Link href={localeHome(locale)} className={styles.brand}><BrandLogo width={180} /></Link>
        <h1 id="admin-sign-in">Administrator sign-in</h1>
      </header>
      <form method="post" className={styles.accountForm} onSubmit={submit} aria-busy={busy}>
        <label>Email or administrator username<input name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button className={styles.submitButton} type="submit" disabled={!ready || busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </section>
  </main>;
}
