"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { unlocalizedPath } from "@the-property-pillar/contracts";
import {PageContentSkeleton} from "@/components/ui/page-skeleton";
import {navigationSearchMatches} from "./directory-navigation";
type Pending = { href: string; from: string };
const NavigationContext = createContext<{
  pending: Pending | null;
  begin: (href: string) => void;
}>({ pending: null, begin: () => {} });
export const useMarketplaceNavigation = () => useContext(NavigationContext);
export function MarketplaceNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [pending, setPending] = useState<Pending | null>(null);
  const begin = useCallback((href: string) => {
    const from = window.location.pathname + window.location.search;
    if (from === href) {
      flushSync(() => setPending(null));
      return;
    }
    flushSync(() => setPending({ href, from }));
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    if (!pending) return;
    const current = new URL(window.location.href),
      target = new URL(pending.href, current);
    if (
      current.pathname === target.pathname &&
      current.pathname + current.search !== pending.from &&
      navigationSearchMatches(current.searchParams,target.searchParams)
    )
      setPending(null);
  }, [pathname, children, pending]);
  useEffect(() => {
    const cancel = () => setPending(null);
    window.addEventListener("popstate", cancel);
    return () => window.removeEventListener("popstate", cancel);
  }, []);
  return (
    <NavigationContext.Provider value={{ pending, begin }}>
      {children}
    </NavigationContext.Provider>
  );
}
const titles: Record<string, string> = {
  properties: "Properties for sale",
  dealers: "Property dealers",
  builders: "Builders",
  materials: "Construction materials",
  workers: "Skilled workers",
  professionals: "Professionals",
  jobs: "Jobs",
  projects: "Builder projects",
  "finance-services": "Home loans",
};
export function MarketplaceNavigationSkeleton({ href }: { href?: string }) {
  const pathname = usePathname(),
    url = new URL(href ?? pathname, "https://marketplace.invalid");
  const kind = unlocalizedPath(url.pathname).split("/")[1] ?? "properties";
  const title =
    url.searchParams.get("postedBy") === "BUILDER"
      ? "Builder properties"
      : (titles[kind] ?? "Marketplace");
  return <PageContentSkeleton href={href??pathname} title={kind==="properties"?"Properties":title} navigation/>;
}
export function MarketplaceRouteContent({ children }: { children: ReactNode }) {
  const { pending } = useMarketplaceNavigation();
  return (
    <>
      {pending && <MarketplaceNavigationSkeleton href={pending.href} />}
      <div hidden={Boolean(pending)} data-market-route-content>
        {children}
      </div>
    </>
  );
}
