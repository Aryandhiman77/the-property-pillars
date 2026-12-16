"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LocateFixed, LoaderCircle } from "lucide-react";
import { apiRequest } from "@/lib/api/client";
import { MaterialTextarea } from "@/components/ui/material-fields";
import { capabilities } from "./request-service";
import { acquireServiceLocation } from "./gps";
import { ServiceMap } from "./service-map";
import css from "./services.module.css";
import { saveBuyerDeviceLocation } from "./buyer-location";

type SavedLocation = {
  latitude: number;
  longitude: number;
  accuracy: number;
  address?: string;
  city?: string;
  locality?: string;
  receivedAt: number;
};
export function BuyerServiceLocation() {
  const [location, setLocation] = useState<SavedLocation>(),
    [address, setAddress] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState("");
  const controller = useRef<AbortController | null>(null),
    current = useRef(location);
  current.current = location;
  const locate = useCallback(
    async (previous?: SavedLocation, signal?: AbortSignal) => {
      setBusy(true);
      setError("");
      setNote("");
      try {
        const policy = await capabilities();
        if (signal?.aborted) return;
        const fix = await acquireServiceLocation(policy, signal);
        const next = await saveBuyerDeviceLocation(fix, signal, previous);
        if (signal?.aborted) return;
        setLocation(next);
        setAddress(next.address);
        setNote(
          "Current location saved. You can add your building or street below.",
        );
      } catch (e) {
        if (!signal?.aborted)
          setError(
            e instanceof Error ? e.message : "Location could not be saved.",
          );
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [],
  );
  useEffect(() => {
    const c = new AbortController();
    controller.current = c;
    void (async () => {
      let saved: SavedLocation | undefined;
      try {
        saved = await apiRequest<SavedLocation | undefined>(
          "/skilled-worker-services/private-location",
          { signal: c.signal },
        );
        if (c.signal.aborted) return;
        setLocation(saved ?? undefined);
        setAddress(saved?.address ?? "");
      } catch {
        if (c.signal.aborted) return;
      }
      // Never cause a permission prompt merely by opening the profile.
      try {
        if (
          navigator.permissions &&
          (await navigator.permissions.query({ name: "geolocation" })).state ===
            "granted" &&
          !c.signal.aborted
        )
          await locate(saved, c.signal);
      } catch {}
    })();
    return () => c.abort();
  }, [locate]);
  async function saveAddress() {
    if (!location?.city) return;
    setBusy(true);
    setError("");
    setNote("");
    try {
      await apiRequest("/skilled-worker-services/private-location", {
        method: "PATCH",
        body: {
          address,
          city: location.city,
          locality: location.locality || location.city,
        },
      });
      setLocation({ ...location, address: address.trim() });
      setNote("Service address saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Address could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="account-field-location"
      className={css.panel}
      aria-label="Current service location"
    >
      <h3>Current service location</h3>
      <p className={css.small}>
        Your location and verified profile contact details are shared with the
        worker when you click Request, Call or Show number. If location
        permission is already allowed, your current position is picked up
        automatically.
      </p>
      <button
        type="button"
        className={css.secondary}
        disabled={busy}
        onClick={() => {
          controller.current?.abort();
          const c = new AbortController();
          controller.current = c;
          void locate(current.current, c.signal);
        }}
      >
        {busy ? <LoaderCircle size={16} /> : <LocateFixed size={16} />}{" "}
        {busy ? "Finding location…" : "Use my current location"}
      </button>
      {location && (
        <>
          <label className={css.field} style={{ marginTop: 12 }}>
            Service address
            <MaterialTextarea
              value={address}
              maxLength={1000}
              rows={2}
              placeholder="Building, street and area for this service location"
              onChange={(event) => setAddress(event.target.value)}
              disabled={busy}
            />
          </label>
          <button
            type="button"
            className={css.secondary}
            disabled={
              busy ||
              address.trim().length < 8 ||
              address.trim() === location.address
            }
            onClick={() => void saveAddress()}
          >
            Save service address
          </button>
          <p className={css.small}>
            Reported device accuracy: ±{Math.ceil(location.accuracy)} m. Address
            labels do not move your saved pin.
          </p>
          <ServiceMap destination={location} />
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open location in Google Maps
          </a>
        </>
      )}
      {note && (
        <p role="status" className={css.small}>
          {note}
        </p>
      )}
      {error && (
        <p role="alert" className={css.error}>
          {error}
        </p>
      )}
    </section>
  );
}
