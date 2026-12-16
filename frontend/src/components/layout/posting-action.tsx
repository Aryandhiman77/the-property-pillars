"use client";

import {localePrefix} from "@the-property-pillar/contracts";
import Link from "next/link";
import {useTranslations} from "next-intl";
import {propertyListingHref} from "@/config/marketplace";
import {useMarketplaceSession} from "@/features/auth/marketplace-session";

export function postingAction(locale: string, role: string | undefined, propertyLabel: string) {
  return role === "VENDOR"
    ? {href: `${localePrefix(locale)}/materials/add-product`, label: "Post material", free: false}
    : {href: propertyListingHref(locale), label: propertyLabel, free: true};
}

export function usePostingAction(locale: string) {
  const session = useMarketplaceSession(), t = useTranslations("Site");
  return postingAction(locale, session?.role, t("listProperty"));
}

export function FooterPostingLink({locale}: {locale: string}) {
  const action = usePostingAction(locale);
  return <Link href={action.href}>{action.label}</Link>;
}
