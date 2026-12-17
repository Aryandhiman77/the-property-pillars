"use client";

import {localeHome, localePrefix, unlocalizedPath} from "@the-property-pillar/contracts";
import {NotificationDropdown, useNotifications} from "@/features/dashboard/notifications";
import {FreeBadge} from "@/components/ui/free-badge";
import {useMobileSearchLink} from "@/features/home/mobile-search-link";
import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import {usePathname} from "next/navigation";
import {useEffect, useState} from "react";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {Bell, House, LayoutDashboard, LogIn, Plus, Search} from "lucide-react";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";
import {loginHref, openMarketplaceLogin} from "@/features/auth/login-return";
import {usePostingAction} from "./posting-action";

export function MarketplaceMobileNav({locale}: {locale: string}) {
  const t=useTranslations("Site"),pathname=usePathname();
  const session=useMarketplaceSession(),posting=usePostingAction(locale);
  const prefix=localePrefix(locale),signIn=loginHref(locale),search=useMobileSearchLink(locale);
  const inbox=useNotifications(Boolean(session));
  const [alertsOpen,setAlertsOpen]=useState(false);
  const [allNotifications,setAllNotifications]=useState(false);
  useEffect(()=>{setAlertsOpen(false);setAllNotifications(false);},[pathname]);
  const path=unlocalizedPath(pathname);
  const postPath=new URL(posting.href,"https://marketplace.invalid").pathname;
  const active=alertsOpen?"alerts":path.startsWith("/dashboard")?"dashboard":pathname===postPath?"post":path==="/search"?"search":path==="/login"?"login":"home";
  const items=[
    {id:"home",label:t("home"),href:localeHome(locale),icon:House},
    {id:"search",label:t("search"),href:search.href,icon:Search},
    {id:"post",label:posting.label,href:posting.href,icon:Plus},
    ...(session?[{id:"alerts",label:t("alerts"),href:"#notifications",icon:Bell},{id:"dashboard",label:t("dashboard"),href:`${prefix}/dashboard`,icon:LayoutDashboard}]
      :[{id:"login",label:t("signIn"),href:signIn,icon:LogIn}]),
  ];
  return <>
    <BottomNavigation component="nav" showLabels value={active} aria-label={t("quickLinks")} className={session?"market-mobile-dock":"market-mobile-dock market-mobile-guest"}>
      {items.map(({id,label,href,icon:Icon})=><BottomNavigationAction component={Link} key={id} href={href} value={id}
        onNavigate={id==="search"?search.onNavigate:undefined}
        label={id==="post"?<span className="post-dock-label" data-shine="true">{label} {posting.free&&<FreeBadge/>}</span>:label}
        icon={id==="alerts"?<span className="market-alert-icon"><Bell aria-hidden="true" size={19}/>{inbox.unreadCount>0&&<span className="market-alert-count">{inbox.unreadCount>99?"99+":inbox.unreadCount}</span>}</span>:<Icon aria-hidden="true" size={19}/>}
        aria-current={active===id?"page":undefined} aria-expanded={id==="alerts"?alertsOpen:undefined}
        data-notification-trigger={id==="alerts"||undefined}
        onClick={id==="search"&&path==="/search"?event=>{event.preventDefault();document.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();}:id==="alerts"?event=>{event.preventDefault();void inbox.refresh();setAllNotifications(false);setAlertsOpen(open=>!open);}:href===signIn?openMarketplaceLogin:undefined}/>)}
    </BottomNavigation>
    {session&&<NotificationDropdown inbox={inbox} hideTrigger open={alertsOpen} allNotifications={allNotifications}
      onOpenChange={open=>{setAlertsOpen(open);if(!open)setAllNotifications(false);}}
      onViewAll={()=>{setAllNotifications(value=>!value);setAlertsOpen(true);}}/>}
  </>;
}
