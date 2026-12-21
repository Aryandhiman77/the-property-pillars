import {localePrefix,unlocalizedPath} from "@the-property-pillar/contracts";
import {safeLoginReturn} from "@the-property-pillar/contracts";
import type {MouseEvent} from "react";

export const loginRequestEvent = "tpp:sign-in";

export function googleSignInHref(locale:string,pathname:string,search="") {
  const next=safeLoginReturn(unlocalizedPath(pathname)==="/login"?new URLSearchParams(search).get("next"):pathname+search,locale);
  return "/api/v1/auth/google/start?"+new URLSearchParams({locale,next});
}

export function loginHref(locale: string, next?: string) {
  return `${localePrefix(locale)}/login${next ? "?" + new URLSearchParams({next: safeLoginReturn(next, locale)}) : ""}`;
}

export function openMarketplaceLogin(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!window.dispatchEvent(new Event(loginRequestEvent, {cancelable: true}))) event.preventDefault();
}
