"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api/client";
import { useMarketplaceSession } from "@/features/auth/marketplace-session";
import { useSiteLocation } from "@/features/location/site-location";
import { ServiceMap } from "./service-map";
import css from "./services.module.css";
export function RememberedServiceLocation({
  preview = false,
}: {
  preview?: boolean;
}) {
  const session = useMarketplaceSession(),
    { place, selectPlace } = useSiteLocation();
  const [location, setLocation] = useState<{
      latitude: number;
      longitude: number;
      accuracy: number;
      receivedAt: number;
    }>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setLocation(undefined);
    if (!session) return;
    const controller = new AbortController();
    void apiRequest<typeof location>(
      "/skilled-worker-services/private-location",
      { signal: controller.signal },
    )
      .then((value) => setLocation(value ?? undefined))
      .catch(() => {});
    return () => controller.abort();
  }, [session]);
  if (!location) return null;
  async function select() {
    setBusy(true);
    setError("");
    try {
      const city = await apiRequest<{
        name: string;
        region: string;
        countryCode: string;
      } | null>(
        "/locations/nearest?" +
          new URLSearchParams({
            latitude: String(location!.latitude),
            longitude: String(location!.longitude),
          }),
      );
      selectPlace({
        ...location!,
        area: "",
        city: city?.name ?? "",
        state: city?.region ?? "",
        countryCode: city?.countryCode,
        updatedAt: location!.receivedAt,
        source: "GPS",
      });
    } catch {
      setError("Could not load the remembered location.");
    } finally {
      setBusy(false);
    }
  }
  async function forget() {
    setBusy(true);
    setError("");
    try {
      await apiRequest("/skilled-worker-services/private-location", {
        method: "DELETE",
      });
      if (
        place?.source === "GPS" &&
        place.latitude === location!.latitude &&
        place.longitude === location!.longitude
      )
        selectPlace(null);
      setLocation(undefined);
    } catch {
      setError("Could not clear the remembered location.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={css.small} aria-label="Private remembered location">
      <p>
        Remembered private device location ·{" "}
        {new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
        }).format(new Date(location.receivedAt))}
      </p>
      {preview && (
        <>
          <p>
            This map is private to your account. It does not change your public
            service area or permanent address.
          </p>
          <ServiceMap destination={location} />
        </>
      )}
      <div className={css.actions}>
        <button
          type="button"
          className={css.secondary}
          disabled={busy}
          onClick={() => void select()}
        >
          Use remembered location
        </button>
        <button
          type="button"
          className={css.secondary}
          disabled={busy}
          onClick={() => void forget()}
        >
          Forget location
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
