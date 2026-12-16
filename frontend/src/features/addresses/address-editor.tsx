"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ArrowRight, Check, LocateFixed, LoaderCircle } from "lucide-react";
import type { SavedAddress } from "@the-property-pillar/contracts";
import { MaterialInput, MaterialSelect } from "@/components/ui/material-fields";
import { apiRequest, ApiClientError } from "@/lib/api/client";
import { useSiteLocation } from "@/features/location/site-location";
import { WorkerMap } from "@/features/profiles/worker-fields";
import {
  googleMapsCoordinates,
  googleMapsPinUrl,
} from "@/features/location/precise-location";
import type { WorkLocationPoint } from "@/features/profiles/free-work-pin-editor";
import { useAddressBook } from "./address-book";
import css from "./addresses.module.css";

type Draft = {
  name: string;
  mobile: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  city: string;
  state: string;
  countryCode: string;
  postalCode: string;
  isDefault: boolean;
};
type Suggestion = Partial<
  Pick<
    Draft,
    | "addressLine1"
    | "addressLine2"
    | "landmark"
    | "city"
    | "state"
    | "countryCode"
    | "postalCode"
  >
>;
const addressFields = [
  ["name", "Name", true, "e.g. Anubhav Sharma"],
  ["mobile", "Mobile number", true, "e.g. +91 98765 43210"],
  [
    "addressLine1",
    "Address line 1",
    true,
    "House / flat number, building and street",
  ],
  ["addressLine2", "Address line 2", false, "Area, sector or neighbourhood"],
  ["landmark", "Landmark", true, "e.g. Near the community park"],
  ["postalCode", "Postal code", true, "e.g. 133001"],
  ["city", "City", true, "e.g. Ambala"],
  ["state", "State / region", false, "e.g. Haryana"],
] as const;

export function AddressEditor({
  address,
  name = "",
  onSaved,
  onCancel,
}: {
  address?: SavedAddress;
  name?: string;
  onSaved: (address: SavedAddress) => void;
  onCancel: () => void;
}) {
  const book = useAddressBook(),
    { place, countryOptions } = useSiteLocation();
  const [draft, setDraft] = useState<Draft>(() => ({
    name: address?.name ?? name,
    mobile: address?.mobile ?? "",
    addressLine1:
      address?.addressLine1 ?? book.locationDraft?.addressLine1 ?? "",
    addressLine2:
      address?.addressLine2 ?? book.locationDraft?.addressLine2 ?? "",
    landmark: address?.landmark ?? book.locationDraft?.landmark ?? "",
    city: address?.city ?? book.locationDraft?.city ?? "",
    state: address?.state ?? book.locationDraft?.state ?? "",
    countryCode:
      address?.countryCode ??
      book.locationDraft?.countryCode ??
      place?.countryCode ??
      "IN",
    postalCode: address?.postalCode ?? book.locationDraft?.postalCode ?? "",
    isDefault: address?.isDefault ?? !book.items.length,
  }));
  const initialLink = address
    ? googleMapsPinUrl(address)
    : book.fix
      ? googleMapsPinUrl(book.fix)
      : book.locationDraft
        ? googleMapsPinUrl(book.locationDraft)
        : "";
  const [link, setLink] = useState(initialLink),
    [pinText, setPinText] = useState(initialLink),
    [mapDraft, setMapDraft] = useState<WorkLocationPoint>(),
    [source, setSource] = useState<"GPS" | "MANUAL">(
      address?.source ?? "MANUAL",
    ),
    [stage, setStage] = useState<"details" | "map">("details"),
    [confirmed, setConfirmed] = useState(false),
    [pinSelected, setPinSelected] = useState(false),
    [busy, setBusy] = useState(false),
    [seeding, setSeeding] = useState(false),
    [applying, setApplying] = useState(false),
    [errors, setErrors] = useState<Record<string, string>>({}),
    [error, setError] = useState(""),
    [postalStatus, setPostalStatus] = useState(""),
    [resolving, setResolving] = useState(false);
  const touched = useRef(
      new Set<keyof Draft>(
        address
          ? (Object.keys(address).filter(
              (key) => key in draft,
            ) as (keyof Draft)[])
          : [],
      ),
    ),
    changes = useRef<Partial<Record<keyof Draft, number>>>({}),
    version = useRef(0),
    mounted = useRef(true),
    manualPin = useRef(false),
    appliedFix = useRef<number | undefined>(undefined),
    stageRef = useRef(stage),
    confirmedPinLink = useRef(""),
    linkTurn = useRef(0);
  stageRef.current = stage;
  const point = googleMapsCoordinates(link),
    firstAddress = !address && !book.items.length;
  const invalidate = useCallback(() => {
    version.current++;
    linkTurn.current++;
    appliedFix.current = undefined;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      invalidate();
    };
  }, [invalidate]);
  const resolve = useCallback(async (pin: WorkLocationPoint) => {
    const turn = ++version.current,
      snapshot = { ...changes.current };
    setResolving(true);
    try {
      const result = await apiRequest<Suggestion>(
        "/locations/reverse-address",
        {
          method: "POST",
          body: { latitude: pin.latitude, longitude: pin.longitude },
        },
      );
      if (!mounted.current || turn !== version.current) return;
      setDraft((old) => {
        const next = { ...old };
        for (const key of [
          "addressLine1",
          "addressLine2",
          "landmark",
          "city",
          "state",
          "countryCode",
          "postalCode",
        ] as const) {
          if (
            typeof result[key] === "string" &&
            result[key] &&
            !touched.current.has(key) &&
            snapshot[key] === changes.current[key]
          )
            next[key] = result[key]!;
        }
        return next;
      });
    } catch {
      /* Keep the exact pin and editable address when a provider is unavailable. */
    } finally {
      if (mounted.current && turn === version.current) setResolving(false);
    }
  }, []);
  const selectPin = useCallback(
    (pin: WorkLocationPoint, gps = false) => {
      const next = googleMapsPinUrl(pin);
      setLink(next);
      setPinText(next);
      setSource(gps ? "GPS" : "MANUAL");
      setConfirmed(false);
      setPinSelected(false);
      setMapDraft(stageRef.current === "map" ? pin : undefined);
      void resolve(pin);
    },
    [resolve],
  );
  useEffect(() => {
    if (address) return;
    const c = new AbortController();
    void apiRequest<{ phone: string | null; fullName: string }>(
      "/account/profile",
      { signal: c.signal },
    )
      .then((p) =>
        setDraft((old) => ({
          ...old,
          name: old.name || p.fullName,
          mobile: old.mobile || p.phone || "",
        })),
      )
      .catch(() => {});
    return () => c.abort();
  }, [address]);
  const locate = book.locateAddress;
  useEffect(() => {
    if (address) return;
    let active = true;
    void (async () => {
      try {
        if (
          navigator.permissions &&
          (await navigator.permissions.query({ name: "geolocation" })).state ===
            "granted" &&
          active
        )
          await locate();
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [address, locate]);
  useEffect(() => {
    if (
      address ||
      !book.fix ||
      manualPin.current ||
      appliedFix.current === book.fix.deviceAt
    )
      return;
    appliedFix.current = book.fix.deviceAt;
    selectPin(book.fix, true);
  }, [address, book.fix, selectPin]);
  useEffect(() => {
    if (draft.countryCode !== "IN" || !/^\d{6}$/.test(draft.postalCode)) {
      setPostalStatus("");
      return;
    }
    const c = new AbortController(),
      snapshot = { ...changes.current },
      turn = ++version.current;
    setResolving(false);
    setPostalStatus("Looking up postal code…");
    const timer = setTimeout(() => {
      void apiRequest<{ city: string; state: string }>(
        "/locations/pincode/" + draft.postalCode,
        { signal: c.signal },
      )
        .then((result) => {
          if (c.signal.aborted || !mounted.current || turn !== version.current)
            return;
          setDraft((old) => ({
            ...old,
            city:
              snapshot.city === changes.current.city ? result.city : old.city,
            state:
              snapshot.state === changes.current.state
                ? result.state
                : old.state,
            countryCode: "IN",
          }));
          setErrors((old) => ({
            ...old,
            city: "",
            state: "",
            countryCode: "",
          }));
          setPostalStatus("City, state and country filled from postal code.");
        })
        .catch(() => {
          if (!c.signal.aborted && mounted.current)
            setPostalStatus(
              "Enter city and state manually if this postal code is unavailable.",
            );
        });
    }, 400);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [draft.countryCode, draft.postalCode]);
  function update(key: keyof Draft, value: string | boolean) {
    touched.current.add(key);
    changes.current[key] = (changes.current[key] ?? 0) + 1;
    if (key === "postalCode" || key === "countryCode") {
      version.current++;
      setResolving(false);
    }
    setDraft((old) => ({ ...old, [key]: value }));
    setErrors((old) => ({ ...old, [key]: "" }));
    setConfirmed(false);
  }
  function detailsValid() {
    const invalid: Record<string, string> = {};
    for (const [key, min] of [
      ["name", 2],
      ["addressLine1", 3],
      ["landmark", 1],
      ["postalCode", 1],
      ["city", 2],
    ] as const)
      if (draft[key].trim().length < min)
        invalid[key] =
          `Enter ${key === "name" ? "a contact name" : key === "city" ? "a city" : key === "landmark" ? "a landmark" : key === "postalCode" ? "a postal code" : "the building and street address"}.`;
    if (
      draft.countryCode === "IN" &&
      !/^[1-9]\d{5}$/.test(draft.postalCode.trim())
    )
      invalid.postalCode = "Enter a valid six-digit postal code.";
    if (!draft.mobile.trim()) invalid.mobile = "Enter a mobile number.";
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      setError("Check the highlighted address fields.");
      document
        .querySelector<HTMLElement>(`[name="${Object.keys(invalid)[0]}"]`)
        ?.focus();
      return false;
    }
    setError("");
    return true;
  }
  async function seedMap() {
    setSeeding(true);
    setError("");
    try {
      const centre = await apiRequest<WorkLocationPoint>(
        "/locations/map-centre?" +
          new URLSearchParams({ city: draft.city, country: draft.countryCode }),
      );
      if (mounted.current) {
        manualPin.current = true;
        setMapDraft(centre);
        setSource("MANUAL");
      }
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error
            ? e.message
            : "Paste a Google Maps pin link to position the map.",
        );
    } finally {
      if (mounted.current) setSeeding(false);
    }
  }
  async function nextStep() {
    if (!detailsValid()) return;
    setStage("map");
    if (point) setMapDraft(confirmed ? undefined : point);
    else await seedMap();
  }
  async function applyLink() {
    if (applying) return;
    const turn = ++linkTurn.current;
    setApplying(true);
    setError("");
    try {
      const pin =
        googleMapsCoordinates(pinText) ??
        (await apiRequest<WorkLocationPoint>("/locations/resolve-pin", {
          method: "POST",
          body: { link: pinText },
        }));
      if (mounted.current && turn === linkTurn.current) {
        manualPin.current = true;
        selectPin(pin);
      }
    } catch (e) {
      if (mounted.current && turn === linkTurn.current)
        setError(
          e instanceof Error
            ? e.message
            : "Paste a Google Maps link containing a pin.",
        );
    } finally {
      if (mounted.current && turn === linkTurn.current) setApplying(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    if (stage === "details") {
      await nextStep();
      return;
    }
    if (!detailsValid()) {
      setStage("details");
      return;
    }
    if (!point || mapDraft || !confirmed || !pinSelected) {
      setErrors({
        pinConfirmed:
          "Choose Use this location to confirm your pin before saving.",
      });
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<SavedAddress>(
        "/account/addresses" + (address ? "/" + address.id : ""),
        {
          method: address ? "PATCH" : "POST",
          body: {
            ...draft,
            ...point,
            county: address?.county || book.locationDraft?.county || place?.county || "",
            source,
            accuracy:
              source === "GPS"
                ? (book.fix?.accuracy ?? address?.accuracy ?? null)
                : null,
            pinConfirmed: true,
            ...(address ? { updatedAt: address.updatedAt } : {}),
          },
        },
      );
      book.saved(result);
      onSaved(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Address could not be saved.");
      if (e instanceof ApiClientError) setErrors(e.fieldErrors);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <form className={css.editor} onSubmit={submit} noValidate>
      <div className={css.heading}>
        <div>
          <h3>{address ? "Edit address" : "Add address"}</h3>
          <p>
            {stage === "details"
              ? "1. Address details"
              : "2. Confirm map location"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (stage === "map" ? setStage("details") : onCancel())}
          className={css.edit}
        >
          Back
        </button>
      </div>
      <fieldset disabled={busy}>
        <div className={css.fields} hidden={stage !== "details"}>
          {addressFields.map(([key, label, required, placeholder]) => (
            <label key={key} className={css.field}>
              <span>
                {label}
                {required && " *"}
              </span>
              <MaterialInput
                name={key}
                value={draft[key]}
                required={required}
                maxLength={
                  key === "mobile" ? 25 : key === "postalCode" ? 20 : 300
                }
                type={key === "mobile" ? "tel" : "text"}
                autoComplete={
                  key === "postalCode"
                    ? "postal-code"
                    : key === "addressLine1"
                      ? "address-line1"
                      : key === "addressLine2"
                        ? "address-line2"
                        : undefined
                }
                placeholder={placeholder}
                aria-invalid={Boolean(errors[key])}
                aria-describedby={
                  errors[key] ? `address-error-${key}` : undefined
                }
                onChange={(e) => update(key, e.target.value)}
              />
              {errors[key] && (
                <small id={`address-error-${key}`} role="alert">
                  {errors[key]}
                </small>
              )}
              {key === "postalCode" && postalStatus && (
                <small className={css.note} role="status">
                  {postalStatus}
                </small>
              )}
            </label>
          ))}
          <label className={css.field}>
            <span>Country *</span>
            <MaterialSelect
              name="countryCode"
              required
              value={draft.countryCode}
              onChange={(e) => update("countryCode", e.target.value)}
            >
              {countryOptions.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
            </MaterialSelect>
            {errors.countryCode && (
              <small role="alert">{errors.countryCode}</small>
            )}
          </label>
        </div>
        {stage === "map" && (
          <section className={css.location} aria-label="Address map location">
            <div className={css.heading}>
              <h4>Exact address location *</h4>
              <button
                type="button"
                className={css.secondary}
                disabled={book.locating}
                onClick={async () => {
                  const fix = await book.locateAddress();
                  if (fix && mounted.current) {
                    manualPin.current = false;
                    appliedFix.current = fix.deviceAt;
                    selectPin(fix, true);
                  }
                }}
              >
                {book.locating ? (
                  <LoaderCircle size={15} />
                ) : (
                  <LocateFixed size={15} />
                )}{" "}
                {book.locating ? "Finding location…" : "Use my location"}
              </button>
            </div>
            <label className={css.field}>
              <span>Google Maps link</span>
              <div className={css.pinLink}>
                <MaterialInput
                  name="googleMapsLink"
                  value={pinText}
                  placeholder="Paste your Google Maps place or share link"
                  onChange={(e) => {
                    linkTurn.current++;
                    setApplying(false);
                    setPinText(e.target.value);
                    setConfirmed(false);
                  }}
                />
                <button
                  type="button"
                  className={css.secondary}
                  disabled={applying || !pinText.trim()}
                  onClick={() => void applyLink()}
                >
                  {applying ? "Applying…" : "Apply link"}
                </button>
              </div>
            </label>
            {!point && !mapDraft && (
              <button
                type="button"
                className={css.secondary}
                disabled={seeding}
                onClick={() => void seedMap()}
              >
                {seeding ? "Loading map…" : "Choose pin on map"}
              </button>
            )}
            <div className={css.map}>
              <WorkerMap
                label="Address location"
                link={link}
                draft={mapDraft}
                confirmed={!mapDraft && pinSelected}
                onEdit={(pin) => {
                  manualPin.current = true;
                  setMapDraft(pin);
                  setConfirmed(false);
                  setPinSelected(false);
                }}
                onDismissDraft={() => {
                  setMapDraft(undefined);
                  if (confirmedPinLink.current) {
                    setLink(confirmedPinLink.current);
                    setPinText(confirmedPinLink.current);
                    setPinSelected(true);
                    setConfirmed(true);
                  } else setStage("details");
                }}
                onChange={(next) => {
                  manualPin.current = true;
                  setLink(next);
                  setPinText(next);
                  setMapDraft(undefined);
                  setSource("MANUAL");
                  setConfirmed(true);
                  setPinSelected(true);
                  confirmedPinLink.current = next;
                  setErrors((old) => ({ ...old, pinConfirmed: "" }));
                  const pin = googleMapsCoordinates(next);
                  if (pin) void resolve(pin);
                }}
              />
            </div>
            <label className={css.check}>
              <input
                name="pinConfirmed"
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm this address and map pin.
            </label>
            {errors.pinConfirmed && (
              <p role="alert" className={css.error}>
                {errors.pinConfirmed}
              </p>
            )}
            <small className={css.note}>
              Address suggestions:{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
              >
                © OpenStreetMap contributors
              </a>
              . Check your building and street before saving.
            </small>
          </section>
        )}
        <div className={css.defaultChoice}>
          {firstAddress || address?.isDefault ? (
            <small>
              <Check size={13} />{" "}
              {firstAddress
                ? "Your first address is automatically the default."
                : "Default address"}
            </small>
          ) : (
            <button
              type="button"
              className={css.defaultButton}
              aria-pressed={draft.isDefault}
              onClick={() => update("isDefault", !draft.isDefault)}
            >
              {draft.isDefault && <Check size={13} />}Set as default
            </button>
          )}
        </div>
      </fieldset>
      {(book.locating || resolving) && stage === "details" && (
        <p role="status" className={css.note}>
          Filling your location details…
        </p>
      )}
      {error && (
        <p role="alert" className={css.error}>
          {error}
        </p>
      )}
      <div className={css.actions}>
        <button
          type="button"
          className={css.secondary}
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={css.primary}
          disabled={busy || seeding}
        >
          {busy ? (
            "Saving…"
          ) : stage === "details" ? (
            <>
              Next: map location <ArrowRight size={15} />
            </>
          ) : (
            "Save address"
          )}
        </button>
      </div>
    </form>
  );
}
