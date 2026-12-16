"use client";

import {localeHome, localePrefix} from "@the-property-pillar/contracts";
import {FreeBadge} from "@/components/ui/free-badge";
import {useMobileSearchLink} from "@/features/home/mobile-search-link";
import BottomNavigation from "@mui/material/BottomNavigation";
import BottomNavigationAction from "@mui/material/BottomNavigationAction";
import {usePathname} from "next/navigation";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {Bell, House, LayoutDashboard, LogIn, Plus, Search} from "lucide-react";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";
import {loginHref, openMarketplaceLogin} from "@/features/auth/login-return";
import {usePostingAction} from "./posting-action";

export function MarketplaceMobileNav({locale}: {locale: string}) {
  const t = useTranslations("Site");
  const pathname = usePathname();
  const session = useMarketplaceSession();
  const posting = usePostingAction(locale);
  const prefix = localePrefix(locale);
  const signIn = loginHref(locale);
  const search = useMobileSearchLink(locale);
  const items = [
    {label: t("home"), href: localeHome(locale), icon: House},
    {label: t("search"), href: search.href, icon: Search},
    {label: posting.label, href: posting.href, icon: Plus},
    ...(session ? [{label: t("alerts"), href: `${prefix}/dashboard/notifications`, icon: Bell}, {label: t("dashboard"), href: `${prefix}/dashboard`, icon: LayoutDashboard}]
      : [{label: t("signIn"), href: signIn, icon: LogIn}]),
  ];
  return (
    <BottomNavigation component="nav" showLabels value={pathname} aria-label={t("quickLinks")} className={session ? "market-mobile-dock" : "market-mobile-dock market-mobile-guest"}>
      {items.map(({label, href, icon: Icon}) => (
        <BottomNavigationAction component={Link} key={href} href={href} value={href} onNavigate={Icon === Search ? search.onNavigate : undefined} label={Icon === Plus ? <span className="post-dock-label" data-shine="true">{label} {posting.free && <FreeBadge />}</span> : label} icon={<Icon aria-hidden="true" size={19} />} aria-current={pathname === href ? "page" : undefined} onClick={href === signIn ? openMarketplaceLogin : undefined} />
      ))}
    </BottomNavigation>
  );
}
