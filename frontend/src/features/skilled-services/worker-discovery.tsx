"use client";
import Link from "next/link";
import {
  localePrefix,
  type SkilledService,
} from "@the-property-pillar/contracts";
import { useDiscoveryLocation as useSiteLocation } from "@/features/location/use-discovery-location";
import {discoveryLocationParams,scopedLocationHref} from "@/features/location/discovery-location";
import { useListingQuery } from "@/features/marketplace/use-listing-query";
import type { Listing } from "@/features/marketplace/directory";
import {
  WorkerCard,
  SkilledWorkerCardSkeleton,
} from "@/features/marketplace/worker-card";
import { HomeRail } from "@/features/home/home-rail";
import css from "./worker-discovery.module.css";

export function SkilledWorkerCarousel({
  locale,
  title = "Find Skilled Workers Near You",
  subtitle = "Connect with skilled professionals for your home, construction and maintenance needs.",
  city,
  trade,
  exclude,
  omit = [],
  origin,
  country,
}: {
  locale: string;
  title?: string;
  subtitle?: string;
  city?: string;
  trade?: string;
  exclude?: string;
  omit?: string[];
  origin?: { latitude: number; longitude: number };
  country?: string;
}) {
  const { place } = useSiteLocation(),
    params = new URLSearchParams({ limit: "8" });
  if (!city) for (const [key,value] of discoveryLocationParams(place)) params.append(key,value);
  if (city) params.set("location",city);
  if (city || place?.city) params.set("nearCity", city || place!.city);
  if (country || place?.countryCode)
    params.set("nearCountry", country || place!.countryCode!);
  if (origin) {
    params.set("latitude", String(origin.latitude));
    params.set("longitude", String(origin.longitude));
  } else if (!city && place?.latitude != null && place.longitude != null) {
    params.set("latitude", String(place.latitude));
    params.set("longitude", String(place.longitude));
  }
  if (trade) params.set("trade", trade);
  const excluded = [exclude, ...omit].filter(Boolean);
  if (excluded.length) params.set("exclude", excluded.join(","));
  const { data, error } = useListingQuery<Listing[]>(
    "/public/workers?" + params,{waitForLocation:!city&&!origin},
  );
  const items = data?.filter(
    (item) => !omit.includes(String(item.data.advertiserId)),
  );
  if (error || (data && !items?.length)) return null;
  return (
    <section className={css.section} aria-label={title}>
      <header>
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
          {!city && !place?.city && (
            <small>
              Choose a location from the website header for local
              recommendations.
            </small>
          )}
        </div>
        <Link href={scopedLocationHref(`${localePrefix(locale)}/workers`,city?{city,countryCode:country||place?.countryCode}:place,trade?{trade}:undefined)}>
          View All Skilled Workers ↗
        </Link>
      </header>
      <HomeRail
        label={title}
        stateKey={title + "-" + (city || place?.city || "all")}
        className={css.rail}
        headerControls
      >
        {!data
          ? Array.from({ length: 4 }, (_, index) => (
              <SkilledWorkerCardSkeleton key={index} />
            ))
          : items?.map((item) => (
              <WorkerCard key={item.id} item={item} locale={locale} />
            ))}
      </HomeRail>
    </section>
  );
}
export function WorkerRecommendations({
  service,
  locale,
}: {
  service: SkilledService;
  locale: string;
}) {
  const origin =
    service.destination?.latitude != null &&
    service.destination.longitude != null
      ? {
          latitude: service.destination.latitude,
          longitude: service.destination.longitude,
        }
      : undefined;
  const params = new URLSearchParams({
    limit: "8",
    trade: service.category,
    nearCity: service.city,
    exclude: service.worker.id,
  });
  if (origin) {
    params.set("latitude", String(origin.latitude));
    params.set("longitude", String(origin.longitude));
  }
  const similar = useListingQuery<Listing[]>("/public/workers?" + params).data;
  return (
    <div className={css.recommendations}>
      <SkilledWorkerCarousel
        locale={locale}
        title="Other Skilled Workers Near You"
        subtitle="Discover more skilled professionals serving your area."
        city={service.city}
        origin={origin}
        exclude={service.worker.id}
        omit={similar?.map((item) => String(item.data.advertiserId))}
      />
      <SkilledWorkerCarousel
        locale={locale}
        title="Similar Skilled Workers"
        subtitle="Explore professionals with a matching work purpose."
        city={service.city}
        origin={origin}
        trade={service.category}
        exclude={service.worker.id}
      />
    </div>
  );
}
