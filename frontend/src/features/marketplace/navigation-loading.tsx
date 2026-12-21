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
import { Skeleton, LoadingRows } from "@/components/ui/loading-skeleton";
import { ListingGridSkeleton } from "./listing-grid-skeleton";
import { isDirectory } from "@/config/marketplace";
import {LocationTitle} from "@/features/location/location-title";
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
      [...target.searchParams].every(
        ([key, value]) => current.searchParams.get(key) === value,
      )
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
  return (
    <main
      className="market-width market-navigation-skeleton"
      data-market-navigation-loading
      aria-busy="true"
      aria-label={`Loading ${title.toLowerCase()}`}
    >
      <h1><LocationTitle title={kind==="properties"?"Properties":title} query={url.searchParams.toString()}/></h1>
      {kind === "properties" && (
        <div className="market-navigation-tabs" aria-hidden="true">
          <span>Buy</span>
          <span>Rent</span>
          <span>Commercial</span>
        </div>
      )}
      <div className="market-navigation-body"><aside className="market-navigation-filters" aria-hidden="true"><strong>Filters</strong>{Array.from({length:6},(_,index)=><Skeleton key={index}/>)}</aside><div>
      <div className="market-navigation-search" aria-hidden="true">
        <Skeleton />
        <Skeleton />
      </div>
      <div className="market-navigation-toolbar" aria-hidden="true">
        <Skeleton />
        <Skeleton />
      </div>
      {kind === "builders" ? <ListingGridSkeleton kind="dealers" count={6}/> : isDirectory(kind) ? (
        <ListingGridSkeleton kind={kind} count={6} />
      ) : (
        <LoadingRows label="Loading page" count={5} />
      )}
      </div></div>
    </main>
  );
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
