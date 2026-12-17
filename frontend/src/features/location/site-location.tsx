"use client";

import { localePrefix } from "@the-property-pillar/contracts";
import { MaterialInput, MaterialSelect } from "@/components/ui/material-fields";
import MuiButton from "@mui/material/Button";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { ChevronDown, LocateFixed, MapPin, Search, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { countryName, listingCountries } from "@/config/listing-geography";
import { useTranslations } from "next-intl";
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
import {scopedLocationHref} from "./discovery-location";

export type Place = {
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

export function SiteLocationLabel({ locale }: { locale: string }) {
  const t = useTranslations("Site");
  const {
    place,
    status,
    locationMessage,
    locate,
    selectPlace,
    countryOptions,
    addressCandidate,
    setAddressCandidate,
  } = useSiteLocation();
  const router = useRouter();
  const pathname = usePathname();
  const directory = [
    "workers",
    "properties",
    "materials",
    "dealers",
    "professionals",
    "jobs",
    "projects",
  ].find(
    (kind) => pathname.replace(/\/$/, "") === `${localePrefix(locale)}/${kind}`,
  );
  const menu = useRef<HTMLDetailsElement>(null);
  const [opened, setOpened] = useState(false);
  const name = [
    ...new Set(
      [
        place?.city || place?.county || place?.state,
        countryName(place?.countryCode, countryOptions) || place?.country,
      ].filter(Boolean),
    ),
  ].join(", ");
  const hasPoint =
    typeof place?.latitude === "number" && typeof place.longitude === "number";
  const approximate =
    hasPoint &&
    typeof place?.accuracy === "number" &&
    place.accuracy > siteAddressAccuracy;
  const label = name
    ? approximate
      ? `≈ ${name}`
      : name
    : hasPoint
      ? "Location detected"
      : status === "loading"
        ? t("findingLocation")
        : status === "denied"
          ? "Location blocked"
          : status === "unavailable"
            ? "Location unavailable"
            : t("chooseLocation");
  const message =
    locationMessage ||
    (!name && hasPoint
      ? "Your position was detected, but its address name is unavailable. Enter your city and locality below."
      : "");

  function close() {
    if (menu.current) menu.current.open = false;
  }

  useEffect(() => {
    if (!opened) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target))
        close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        close();
        menu.current?.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [opened]);

  function browse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const country = String(form.get("country") ?? "");
    const city = String(form.get("city") ?? "").trim();
    const area = String(form.get("locality") ?? "").trim();
    const sameCity = Boolean(
      place?.city &&
      city.toLowerCase() === place.city.toLowerCase() &&
      country === place.countryCode,
    );
    const next:Place={
      ...(sameCity
        ? {
            latitude: place?.latitude,
            longitude: place?.longitude,
            accuracy: place?.accuracy,
            deviceAt: place?.deviceAt,
            county: place?.county,
          }
        : {}),
      city,
      area,
      state: sameCity ? (place?.state ?? "") : "",
      countryCode: country || undefined,
      source: "MANUAL",
      updatedAt: Date.now(),
    };
    selectPlace(next);
    if (sameCity && addressCandidate)
      setAddressCandidate({
        ...addressCandidate,
        addressLine2: area,
        city,
        countryCode: country,
      });
    if (menu.current) menu.current.open = false;
    if (!directory)
      router.push(
        scopedLocationHref(`${localePrefix(locale)}/properties`,next),
      );
  }

  return (
    <details
      className="market-popover market-location-menu"
      name="marketplace-header-menus"
      ref={menu}
      onToggle={(event) => setOpened(event.currentTarget.open)}
    >
      <summary
        className="market-location"
        title={message ? `${label}. ${message}` : label}
        data-location-status={status}
        data-location-accuracy={place?.accuracy}
        aria-label={`${t("chooseLocation")} · ${label}`}
      >
        <MapPin size={16} aria-hidden="true" />
        <span aria-live="polite">{label}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </summary>
      {opened && (
        <div
          className="market-popover-menu market-location-panel"
          data-motion="popover"
        >
          <div className="market-location-panel-header">
            <strong>{t("chooseLocation")}</strong>
            <MuiButton
              type="button"
              aria-label={t("close")}
              onClick={() => {
                close();
                menu.current?.querySelector("summary")?.focus();
              }}
            >
              <X size={18} />
            </MuiButton>
          </div>
          <MuiButton
            type="button"
            onClick={locate}
            disabled={status === "loading"}
          >
            <LocateFixed size={16} aria-hidden="true" />
            {t("useLocation")}
          </MuiButton>
          {place && (
            <MuiButton type="button" onClick={() => selectPlace(null)}>
              Clear selected location
            </MuiButton>
          )}
          {message && <p role="status">{message}</p>}
          {approximate && (
            <p role="status">
              Approximate device location (±{Math.ceil(place!.accuracy!)} m).
              Confirm your exact map pin when adding a service address.
            </p>
          )}
          <form onSubmit={browse}>
            <label>
              {t("country")}
              <MaterialSelect
                name="country"
                defaultValue={place?.countryCode ?? ""}
              >
                <option value="">{t("allCountries")}</option>
                {countryOptions.map(({ label: countryLabel, value }) => (
                  <option key={value} value={value}>
                    {countryLabel}
                  </option>
                ))}
              </MaterialSelect>
            </label>
            <label>
              {t("cityArea")}
              <MaterialInput
                name="city"
                defaultValue={place?.city ?? ""}
                type="search"
                maxLength={80}
                placeholder={t("cityArea")}
              />
            </label>
            <label>
              Locality / neighbourhood
              <MaterialInput
                name="locality"
                defaultValue={place?.area ?? ""}
                maxLength={120}
                placeholder="e.g. your sector or neighbourhood"
              />
            </label>
            <MuiButton variant="contained" type="submit">
              <Search size={15} aria-hidden="true" />
              {directory === "workers"
                ? "Find skilled workers"
                : t("findProperty")}
            </MuiButton>
          </form>
        </div>
      )}
    </details>
  );
}
