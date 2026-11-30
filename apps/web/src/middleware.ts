import createMiddleware from "next-intl/middleware";
import {NextResponse, type NextRequest} from "next/server";
import {defaultLocale, locales} from "@/i18n/config";

const localize = createMiddleware({
  locales,
  defaultLocale,
  localePrefix: "always"
});

export default function middleware(request: NextRequest) {
  if (request.nextUrl.pathname === "/admin/login") {
    const destination = request.nextUrl.clone();
    destination.pathname = `/${defaultLocale}/admin/login`;
    return NextResponse.rewrite(destination);
  }
  return localize(request);
}

export const config = {
  matcher: ["/((?!api|_next|_vercel|__uat(?:/|$)|.*\\..*).*)"]
};
