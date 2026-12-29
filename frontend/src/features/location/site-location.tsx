"use client";

import {SiteLocationPicker} from "./site-location-picker";
import {readSearchLocation} from "./discovery-location";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { countryName, listingCountries } from "@/config/listing-geography";
import { apiRequest } from "@/lib/api/client";
import {
  acquireServiceLocation,
  ServiceGpsError,
} from "@/features/skilled-services/gps";
import {
  reusableSiteGps,
  siteGpsPolicy,
  siteLocationCacheVersion,
  canAutoSaveSiteAddress,
  siteAddressAccuracy,
} from "./site-location-policy";
import {
  type LocationAddressDraft,
  readGuestLocationAddress,
} from "./location-address";

export type Place = {
  cityId?:string;
  locationMode?:"city"|"nearby"|"all";
  addressId?: string;
  postalCode?: string;
  area: string;
  city: string;
  state: string;
  county?: string;
  country?: string;
  stateCode?: string | null;
  countryCode?: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  updatedAt?: number;
  deviceAt?: number;
  source?: "GPS" | "MANUAL" | "ADDRESS";
};
type Status = "idle" | "loading" | "ready" | "denied" | "unavailable";
const cacheKey = "tpp-site-location";
export const searchLocationChangedEvent = "tpp:search-location-changed";
const LocationContext = createContext<{
  place: Place | null;
  status: Status;
  locationMessage: string;
  locate: () => void;
  selectPlace: (place: Place | null) => void;
  addressCandidate: LocationAddressDraft | null;
  setAddressCandidate: (value: LocationAddressDraft | null) => void;
  countryOptions: typeof listingCountries;
}>({
  place: null,
  status: "idle",
  locationMessage: "",
  locate: () => {},
  selectPlace: () => {},
  addressCandidate: null,
  setAddressCandidate: () => {},
  countryOptions: listingCountries,
});

function text(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

export function SiteLocationProvider({
  countryOptions,
  children,
}: {
  countryOptions: typeof listingCountries;
  children: ReactNode;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [locationMessage, setLocationMessage] = useState("");
  const selectedPlace = useRef<Place | null>(null);
  const pending = useRef(false);
  const activeLocation = useRef<AbortController | null>(null);
  const browserPermission = useRef<PermissionState | undefined>(undefined);
  const [addressCandidate, setAddressCandidate] =
    useState<LocationAddressDraft | null>(null);
  const commitPlace = useCallback((next: Place | null) => {
    selectedPlace.current = next;
    setPlace(next);
    setStatus(next ? "ready" : "idle");
    setLocationMessage("");
    try {
      sessionStorage.setItem(
        cacheKey,
        JSON.stringify({
          version: siteLocationCacheVersion,
          status: next ? "ready" : "idle",
          place: next,
        }),
      );
    } catch {}
    window.dispatchEvent(
      new CustomEvent(searchLocationChangedEvent, { detail: next }),
    );
  }, []);
  const selectPlace = useCallback(
    (next: Place | null) => {
      activeLocation.current?.abort();
      pending.current = false;
      commitPlace(next);
    },
    [commitPlace],
  );

  const acquireLocation = useCallback(
    (preserveSelection = false) => {
      if (pending.current) return;
      if (!navigator.geolocation || !window.isSecureContext) {
        setLocationMessage(
          !window.isSecureContext
            ? "Location requires HTTPS or localhost. Open the secure website and retry."
            : "This browser cannot provide a location. Choose your city below.",
        );
        setStatus("unavailable");
        return;
      }
      pending.current = true;
      setLocationMessage("");
      if (!preserveSelection) {
        if (selectedPlace.current?.source === "GPS")
          selectedPlace.current = null;
        setPlace((current) => (current?.source === "GPS" ? null : current));
      }
      setStatus("loading");
      const finish = (next: Status, nearby: Place | null = null) => {
        pending.current = false;
        if (next === "ready") {
          if (preserveSelection) setStatus("ready");
          else commitPlace(nearby);
        } else setStatus(next);
      };
      const controller = new AbortController();
      activeLocation.current = controller;
      void (async () => {
        try {
          const coords = await acquireServiceLocation(
            siteGpsPolicy,
            controller.signal,
          );
          setLocationMessage("Location found. Loading your address...");
          const addressController = new AbortController();
          const cancelAddress = () => addressController.abort();
          controller.signal.addEventListener("abort", cancelAddress, {once: true});
          const addressTimeout = setTimeout(cancelAddress, 8000);
          const result = await apiRequest<Partial<LocationAddressDraft>>(
            "/locations/reverse-address",
            {
              method: "POST",
              body: { latitude: coords.latitude, longitude: coords.longitude },
              signal: addressController.signal,
            },
          ).catch(() => ({}) as Partial<LocationAddressDraft>).finally(() => {
            clearTimeout(addressTimeout);
            controller.signal.removeEventListener("abort", cancelAddress);
          });
          if (controller.signal.aborted) return;
          const code = text(result.countryCode).toUpperCase();
          const candidate: LocationAddressDraft = {
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            addressLine1: String(result.addressLine1 ?? "").slice(0, 300),
            addressLine2: String(result.addressLine2 ?? "").slice(0, 300),
            landmark: String(result.landmark ?? "").slice(0, 200),
            city: text(result.city),
            county: text(result.county),
            country: text(result.country) || countryName(code),
            stateCode: text(result.stateCode),
            state: text(result.state),
            countryCode: countryName(code) ? code : "",
            postalCode: text(result.postalCode).slice(0, 20),
          };
          const precise = canAutoSaveSiteAddress(coords);
          // Keep current pickup available for the header/manual address editor.
          // The address book seeds only the first address, never each pickup.
          setAddressCandidate(candidate);
          const nearby: Place = {
            locationMode:"city",
            area: precise ? candidate.addressLine2 : "",
            city: candidate.city,
            county: candidate.county,
            country: candidate.country,
            stateCode: candidate.stateCode,
            state: candidate.state,
            countryCode: candidate.countryCode || undefined,
            postalCode: candidate.postalCode,
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            updatedAt: Date.now(),
            deviceAt: coords.deviceAt,
            source: "GPS",
          };
          finish("ready", nearby);
          if (!preserveSelection && !nearby.city)
            setLocationMessage(
              "Your position was detected, but its city name could not be loaded. Retry or enter your city and locality below.",
            );
        } catch (error) {
          if (!controller.signal.aborted) {
            setLocationMessage(
              error instanceof ServiceGpsError && error.candidate
                ? `Your device returned a very approximate position (±${Math.ceil(error.candidate.accuracy)} m). Retry or choose your city below.`
                : error instanceof ServiceGpsError && error.code === 2
                  ? "Your device could not provide a location. Check device location services and your network, then retry."
                  : error instanceof Error && /denied/i.test(error.message)
                    ? browserPermission.current === "granted"
                      ? "Browser permission is allowed, but device location access was denied. Check system location settings and retry."
                      : "Location access is blocked. Check browser and device location permissions, then retry."
                    : error instanceof ServiceGpsError && error.code === 3
                      ? "Location pickup timed out. Retry or choose your city and locality below."
                      : "Location pickup failed. Check device location services and retry, or choose your city below.",
            );
            finish(
              error instanceof Error && /denied/i.test(error.message)
                ? "denied"
                : "unavailable",
            );
          }
        }
      })();
    },
    [commitPlace],
  );
  const locate = useCallback(() => acquireLocation(), [acquireLocation]);
  useEffect(() => {
    const current = selectedPlace.current,
      candidate = addressCandidate;
    if (
      !current ||
      current.source !== "GPS" ||
      !candidate ||
      current.latitude !== candidate.latitude ||
      current.longitude !== candidate.longitude ||
      typeof current.accuracy !== "number"
    )
      return;
    const fields = {
      area: current.accuracy <= siteAddressAccuracy ? candidate.addressLine2 : "",
      city: candidate.city,
      county: candidate.county,
      country: candidate.country,
      stateCode: candidate.stateCode,
      state: candidate.state,
      countryCode: candidate.countryCode || undefined,
      postalCode: candidate.postalCode,
    };
    if (
      Object.entries(fields).some(
        ([key, value]) => current[key as keyof Place] !== value,
      )
    )
      commitPlace({ ...current, ...fields });
  }, [addressCandidate, commitPlace]);

  useEffect(() => {
    let active = true;
    let permission: PermissionStatus | undefined;
    setAddressCandidate(readGuestLocationAddress());
    let stored: {
      version?: number;
      status?: Status;
      place?: Place | null;
    } | null = null;
    try {
      stored = JSON.parse(sessionStorage.getItem(cacheKey) ?? "null");
    } catch {}
    if (
      stored?.status === "ready" &&
      stored.place &&
      (stored.place.source === "GPS"
        ? reusableSiteGps(stored.place, stored.version)
        : stored.place.source === "MANUAL" ||
          (stored.place.source === "ADDRESS" &&
            stored.version === siteLocationCacheVersion))
    ) {
      selectedPlace.current = stored.place;
      setPlace(stored.place);
      setStatus("ready");
    } else if (stored?.place) {
      try {
        sessionStorage.removeItem(cacheKey);
      } catch {}
    } else if (
      stored?.status === "denied" ||
      stored?.status === "unavailable"
    ) {
      setStatus(stored.status);
    }
    const requestLocation = () => {
      if (!active) return;
      if(readSearchLocation(new URLSearchParams(window.location.search)))return;
      browserPermission.current = permission?.state;
      if (permission?.state === "denied") {
        activeLocation.current?.abort();
        pending.current = false;
        setStatus("denied");
        setLocationMessage(
          "Allow location in your browser settings to use your current position.",
        );
        return;
      }
      const current = selectedPlace.current;
      if(current?.source==="MANUAL"||current?.source==="ADDRESS")return;
      acquireLocation(Boolean(current && current.source !== "GPS"));
    };
    // Do not let a slow/unsupported Permissions API delay the actual GPS request.
    requestLocation();
    void (async () => {
      try {
        permission = await navigator.permissions?.query({
          name: "geolocation",
        });
      } catch {
        /* Some browsers do not expose geolocation permission queries. */
      }
      if (!active) return;
      permission?.addEventListener?.("change", requestLocation);
    })();
    return () => {
      active = false;
      permission?.removeEventListener?.("change", requestLocation);
      activeLocation.current?.abort();
      pending.current = false;
    };
  }, [acquireLocation]);

  return (
    <LocationContext.Provider
      value={{
        place,
        status,
        locationMessage,
        locate,
        selectPlace,
        addressCandidate,
        setAddressCandidate,
        countryOptions,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useSiteLocation() {
  return useContext(LocationContext);
}

export function SiteLocationLabel({locale}:{locale:string}) { return <SiteLocationPicker locale={locale}/>; }
