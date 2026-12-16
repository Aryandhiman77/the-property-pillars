import {localePrefix} from "@the-property-pillar/contracts";
import {notFound, redirect} from "next/navigation";

import {isAppLocale} from "@/i18n/config";

export default async function NotificationsRedirect({params}: {params: Promise<{locale: string}>}) {
  const {locale} = await params;
  if (!isAppLocale(locale)) notFound();
  redirect(`${localePrefix(locale)}/dashboard?view=notifications`);
}

