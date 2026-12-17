"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import MuiButton from "@mui/material/Button";

import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from "react";
import Link from "next/link";
import Image from "next/image";
import {useTranslations} from "next-intl";
import {LayoutDashboard, LogIn, LogOut, UserRound, ChevronDown} from "lucide-react";
import {ProfileTools} from "@/components/layout/profile-tools";
import {Toaster} from "react-hot-toast";
import {useSession} from "./use-session";
import {LoanEnquirySidebar} from "@/features/marketplace/loan-enquiry-sidebar";
import {useSyncPropertyInterests} from "@/features/home/property-interests";
import {loginHref, openMarketplaceLogin} from "./login-return";
import {AddressBookProvider} from "@/features/addresses/address-book";
import {WorkerContactProvider} from "@/features/skilled-services/worker-contact-context";
import {WorkerTrackingProvider} from "@/features/skilled-services/worker-tracking-context";
export const mobileAccountMenuEvent = "tpp:mobile-account-menu";
const MarketplaceSession = createContext<ReturnType<typeof useSession> | null>(null);

export function MarketplaceSessionProvider({children}: {children: ReactNode}) {
  const auth = useSession();
  useSyncPropertyInterests(auth.session);
  return <MarketplaceSessionScope auth={auth}>{children}<Toaster position="top-right" /></MarketplaceSessionScope>;
}

export function MarketplaceSessionScope({auth, children}: {auth: ReturnType<typeof useSession>; children: ReactNode}) {
  return <MarketplaceSession.Provider value={auth}><AddressBookProvider session={auth.session} sessionState={auth.state}><WorkerContactProvider session={auth.session}><WorkerTrackingProvider session={auth.session} sessionState={auth.state}>{children}</WorkerTrackingProvider></WorkerContactProvider></AddressBookProvider><LoanEnquirySidebar /></MarketplaceSession.Provider>;
}

export function useMarketplaceSession() {
  return useMarketplaceAuth()?.session ?? null;
}

export function useMarketplaceAuth() {
  return useContext(MarketplaceSession);
}

export function MarketplaceAccountLink({locale, label, header, children}: {locale: string; label: string; header?: boolean; children?: ReactNode}) {
  const t = useTranslations("Site");
  const auth = useMarketplaceAuth();
  const session = auth?.session;
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!header || !open) return;
    const outside=(event:PointerEvent)=>{if(event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false);};
    document.addEventListener("pointerdown",outside);
    return ()=>document.removeEventListener("pointerdown",outside);
  },[header,open]);
  const text = session ? label : t("signIn");
  const Icon = session ? LayoutDashboard : LogIn;
  const href = session ? `${localePrefix(locale)}/dashboard` : loginHref(locale);
  const signIn = session ? undefined : openMarketplaceLogin;
  if (header) return <div ref={menu} className="market-account-menu" onPointerEnter={(event) => {if (event.pointerType === "mouse" && matchMedia("(min-width: 801px)").matches) setOpen(true);}}
    onPointerLeave={(event) => {if (event.pointerType === "mouse" && !event.currentTarget.contains(document.activeElement)) setOpen(false);}}
    onBlur={(event) => {if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);}}
    onKeyDown={(event) => {if (event.key === "Escape" && open) {setOpen(false); trigger.current?.focus();}}}>
    <MuiButton className="market-account-icon" type="button" ref={trigger} aria-label={t("profile")} aria-expanded={open}
      onClick={(event) => {
        if (matchMedia("(max-width: 800px)").matches) {
          setOpen(false);
          window.dispatchEvent(new Event(mobileAccountMenuEvent));
          return;
        }
        setOpen(event.detail > 0 && matchMedia("(hover: hover)").matches ? true : !open);
      }}>
      {session?.logoUrl ? <Image src={session.logoUrl} alt="" width={40} height={40} unoptimized /> : session ? <span className="market-account-initials">{session.name.split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]).join("")}</span> : <Image src="/images/profile-avatar.webp" alt="" width={40} height={40} unoptimized />}
      <ChevronDown className="market-account-chevron" size={13} aria-hidden="true"/>
    </MuiButton>
    {open && <div className="market-account-links" data-motion="popover">
      <Link href={href} onClick={event => {setOpen(false); signIn?.(event);}}><Icon size={16} aria-hidden="true" />{text}</Link>
      {session && <Link href={href + "?view=profile"} onClick={() => setOpen(false)}><UserRound size={16} aria-hidden="true" />{t("manageProfile")}</Link>}
      {children}
      <ProfileTools locale={locale} onNavigate={() => setOpen(false)} />
      {session && <MuiButton type="button" className="market-account-logout" disabled={auth.accountBusy} onClick={() => void auth.logout()}>
        <LogOut size={16} aria-hidden="true" />{t("logOut")}
      </MuiButton>}
      {auth?.error && <small role="alert">{auth.error.message}</small>}
    </div>}
  </div>;
  return <Link href={href} onClick={signIn}>{text}</Link>;
}
