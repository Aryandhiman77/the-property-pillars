"use client";
import {useRouter} from "next/navigation";
import {localePrefix} from "@the-property-pillar/contracts";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";
import {NotificationDropdown,useNotifications} from "@/features/dashboard/notifications";
function SignedInNotifications({locale}:{locale:string}) {
 const inbox=useNotifications(),router=useRouter();
 return <div className="market-header-notifications"><NotificationDropdown inbox={inbox} onViewAll={()=>router.push(`${localePrefix(locale)}/dashboard?view=notifications`)}/></div>;
}
export function MarketplaceNotifications({locale}:{locale:string}) {
 const session=useMarketplaceSession();
 return session?<SignedInNotifications locale={locale}/>:null;
}
