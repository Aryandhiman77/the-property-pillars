"use client";
import Link from "next/link";
import {Bell} from "lucide-react";
import {localePrefix} from "@the-property-pillar/contracts";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";
import {useNotifications} from "@/features/dashboard/notifications";
function SignedInNotifications({locale}:{locale:string}) {
 const inbox=useNotifications();
 return <Link className="market-header-notifications" href={`${localePrefix(locale)}/notifications`} aria-label={`Notifications, ${inbox.unreadCount} unread`}><Bell size={20}/>{inbox.unreadCount>0&&<span>{inbox.unreadCount}</span>}</Link>;
}
export function MarketplaceNotifications({locale}:{locale:string}) {
 const session=useMarketplaceSession();
 return session?<SignedInNotifications locale={locale}/>:null;
}
