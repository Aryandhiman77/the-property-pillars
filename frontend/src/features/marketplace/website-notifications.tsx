"use client";
import Link from "next/link";
import {localePrefix} from "@the-property-pillar/contracts";
import {useMarketplaceAuth} from "@/features/auth/marketplace-session";
import {NotificationsPage,useNotifications} from "@/features/dashboard/notifications";
import {loginHref} from "@/features/auth/login-return";
import {LoadingRows} from "@/components/ui/loading-skeleton";
export function WebsiteNotifications({locale}:{locale:string}) {
  const auth=useMarketplaceAuth(),inbox=useNotifications(Boolean(auth?.session));
  return <div className="market-notifications-page">{auth?.state==="loading"?<LoadingRows label="Loading notifications"/>:auth?.session?<NotificationsPage inbox={inbox}/>:<><h1>Notifications</h1><p>Sign in to view your account updates.</p><Link className="market-button" href={loginHref(locale,localePrefix(locale)+"/notifications")}>Sign in</Link></>}</div>;
}
