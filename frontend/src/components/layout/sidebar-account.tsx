"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Image from "next/image";
import Link from "next/link";
import {useEffect, useState} from "react";
import {useRouter} from "next/navigation";
import {useMarketplaceSession, useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {UserRound, ArrowRight, ChevronRight, Calculator, FilePenLine, LayoutDashboard, LogOut} from "lucide-react";
import {useTranslations} from "next-intl";
import {ManualUatLink} from "./manual-uat-link";
import {loginHref} from "@/features/auth/login-return";
import {BuyerIdentity, buyerSummary} from "@/features/dashboard/buyer-overview";
import {roleConfigs} from "@/features/dashboard/role-config";
import type {Workspace} from "@/features/dashboard/types";
import {apiRequest} from "@/lib/api/client";
import {imageSource} from "@/lib/image-source";
import {useWorkerCompletion} from "@/features/profiles/completion-state";
import ui from "./sidebar-navigation.module.css";

export function SidebarAccount({locale, close}: {locale: string; close: () => void}) {
  const session = useMarketplaceSession();
  const completion=useWorkerCompletion(session?.userId??session?.sessionId,session?.role==="BLUE_COLLAR_WORKER");
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace>();
  const [profileCover,setProfileCover]=useState<{session:typeof session;url:string}>();
  const [failedCover,setFailedCover]=useState("");
  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    apiRequest<Workspace>("/workspace", {signal: controller.signal}).then(setWorkspace).catch(() => {});
    if(session.role!=="ADMIN")apiRequest<{files:{id:string;field:string;visibility:string}[]}>("/profiles/me",{signal:controller.signal})
      .then(profile=>{
        if(controller.signal.aborted)return;
        const cover=profile.files.find(file=>file.field==="cover"&&file.visibility==="PUBLIC");
        setProfileCover({session,url:cover?imageSource("/api/v1/profiles/files/"+cover.id):""});
      }).catch(()=>{});
    return () => controller.abort();
  }, [session]);
  if (!session) return <Link className={ui.accountBanner} href={loginHref(locale)} onClick={close}>
    <span className={ui.accountAvatar}><UserRound aria-hidden="true"/></span>
    <span className={ui.accountCopy}><strong>Sign in / Register</strong><small>Access your account, saved properties and more</small></span>
    <span className={ui.accountArrow}><ArrowRight aria-hidden="true"/></span>
  </Link>;
  const logo = imageSource(session.logoUrl);
  const cover=profileCover?.session===session&&profileCover.url!==failedCover?profileCover.url:"";
  return <div className={ui.accountCard} data-cover={cover?true:undefined}>
    {cover&&<Image className={ui.accountCover} src={cover} alt="" fill sizes="(max-width:700px) 90vw,600px" unoptimized onError={()=>setFailedCover(cover)}/>}
    <BuyerIdentity name={session.name} roleLabel={roleConfigs[session.role].label}
      completion={completion?.percentage}
      avatar={<Image src={logo || "/images/account-avatar-placeholder.svg"} alt="" fill sizes="36px" unoptimized style={{borderRadius:"50%",objectFit:"cover",background:"#e8f2f3"}} />}
      summary={buyerSummary(workspace?.collections ?? [], new Date())} ready={Boolean(workspace)} close={null}
      onView={view => {close(); router.push(`${localePrefix(locale)}/dashboard?view=${view}`);}} />
  </div>;
}

export function SidebarAccountActions({locale, close}: {locale: string; close: () => void}) {
  const auth = useMarketplaceAuth();
  const t = useTranslations("Site");
  return <div className={ui.tools}>
    <h2 className={ui.toolsTitle}>Tools &amp; loan services</h2>
    <Link className={ui.row} href={`${localePrefix(locale)}/finance-services#emi-calculator`} onClick={close}>
      <span className={ui.icon}><Calculator aria-hidden="true"/></span><span>{locale === "en" ? "Home loan calculator" : t("loanCalculator")}</span><ChevronRight aria-hidden="true"/>
    </Link>
    <a className={ui.row} data-tone="gold" href="#loan-enquiry" aria-haspopup="dialog" onClick={close}>
      <span className={ui.icon}><FilePenLine aria-hidden="true"/></span><span>{t("loanEnquiry")}</span><ChevronRight aria-hidden="true"/>
    </a>
    {auth?.session && <>
      <Link className={ui.row} href={`${localePrefix(locale)}/dashboard`} onClick={close}>
        <span className={ui.icon}><LayoutDashboard aria-hidden="true"/></span><span>{t("dashboard")}</span><ChevronRight aria-hidden="true"/>
      </Link>
      <Link className={ui.row} href={`${localePrefix(locale)}/dashboard?view=profile`} onClick={close}>
        <span className={ui.icon}><UserRound aria-hidden="true"/></span><span>{t("manageProfile")}</span><ChevronRight aria-hidden="true"/>
      </Link>
      <button className={ui.row} type="button" disabled={auth.accountBusy} onClick={async () => {await auth.logout(); close();}}>
        <span className={ui.icon}><LogOut aria-hidden="true"/></span><span>{t("logOut")}</span><ChevronRight aria-hidden="true"/>
      </button>
    </>}
    <ManualUatLink />
  </div>;
}

