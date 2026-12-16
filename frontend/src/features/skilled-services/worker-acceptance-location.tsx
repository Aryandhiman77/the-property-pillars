"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { useAddressBook } from "@/features/addresses/address-book";
import { apiRequest } from "@/lib/api/client";
import { acquireServiceLocation, liveTrackingGpsPolicy } from "./gps";
import { ServiceMap } from "./service-map";
import css from "./services.module.css";

export type AcceptanceLocation = {
  latitude: number;
  longitude: number;
  address: string;
};
type Pin = { latitude: number; longitude: number };
type Suggestion = {
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
};
export function WorkerAcceptanceLocation({
  serviceId,
  onChange,
  disabled,
}: {
  serviceId: string;
  onChange: (value: AcceptanceLocation | undefined) => void;
  disabled: boolean;
}) {
  const book = useAddressBook(),
    bookRef = useRef(book);
  bookRef.current = book;
  const [point, setPoint] = useState<Pin>(),
    [address, setAddress] = useState(""),
    [locating, setLocating] = useState(false),
    [resolving, setResolving] = useState(false),
    [hint, setHint] = useState("");
  const callback = useRef(onChange),
    pinRef = useRef<Pin | undefined>(undefined),
    gps = useRef<AbortController | undefined>(undefined),
    lookup = useRef<AbortController | undefined>(undefined),
    mounted = useRef(true),
    revision = useRef(0);
  callback.current = onChange;
  const resolvePin = useCallback(async (pin: Pin) => {
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    const turn = ++revision.current;
    pinRef.current = pin;
    setPoint(pin);
    setAddress("");
    setResolving(true);
    callback.current(undefined);
    try {
      const result = await apiRequest<Suggestion>(
        "/locations/reverse-address",
        { method: "POST", body: pin, signal: controller.signal },
      );
      if (
        !mounted.current ||
        controller.signal.aborted ||
        turn !== revision.current
      )
        return;
      const label = [
        ...new Set(
          [
            result.addressLine1,
            result.addressLine2,
            result.city,
            result.state,
            result.postalCode,
            result.country,
          ]
            .map((part) => part?.trim())
            .filter(Boolean),
        ),
      ]
        .join(", ")
        .slice(0, 1000);
      setAddress(label);
      if (label.length >= 5) callback.current({ ...pin, address: label });
      if (!label) setHint("Enter the address for the selected pin below.");
    } catch {
      if (
        mounted.current &&
        !controller.signal.aborted &&
        turn === revision.current
      )
        setHint(
          "The address lookup is unavailable. Enter the address for your selected pin.",
        );
    } finally {
      if (
        mounted.current &&
        !controller.signal.aborted &&
        turn === revision.current
      )
        setResolving(false);
    }
  }, []);
  const locate = useCallback(() => {
    gps.current?.abort();
    const controller = new AbortController();
    gps.current = controller;
    setLocating(true);
    setHint("");
    callback.current(undefined);
    void acquireServiceLocation(liveTrackingGpsPolicy(), controller.signal)
      .then((fix) => {
        if (mounted.current && !controller.signal.aborted)
          void resolvePin({ latitude: fix.latitude, longitude: fix.longitude });
      })
      .catch(() => {
        if (!mounted.current || controller.signal.aborted) return;
        setHint(
          "Tap the map or drag the pin to confirm your starting location.",
        );
        if (pinRef.current) void resolvePin(pinRef.current);
      })
      .finally(() => {
        if (mounted.current && !controller.signal.aborted) setLocating(false);
      });
  }, [resolvePin]);
  useEffect(() => {
    mounted.current = true;
    callback.current(undefined);
    const initial =
      bookRef.current.fix ??
      bookRef.current.items.find(
        (item) =>
          item.isDefault && item.latitude != null && item.longitude != null,
      );
    if (initial && initial.latitude != null && initial.longitude != null) {
      const pin = { latitude: initial.latitude, longitude: initial.longitude };
      pinRef.current = pin;
      setPoint(pin);
    }
    locate();
    return () => {
      mounted.current = false;
      gps.current?.abort();
      lookup.current?.abort();
    };
  }, [serviceId, locate]);
  useEffect(() => {
    if (disabled) {
      gps.current?.abort();
      lookup.current?.abort();
    }
  }, [disabled]);
  return (
    <section
      className={css.acceptanceLocation}
      aria-label="Confirm worker starting location"
    >
      <div className={css.workerAddressHeading}>
        <div>
          <h3>Your starting location</h3>
          <p>Choose the exact place where you are starting this service.</p>
        </div>
        <button
          type="button"
          className={css.secondary}
          disabled={disabled || locating}
          onClick={locate}
        >
          <LocateFixed size={16} />
          {locating ? "Finding location…" : "Refresh device location"}
        </button>
      </div>
      <ServiceMap
        point={point}
        editablePoint
        onSelect={
          disabled
            ? undefined
            : (pin) => {
                gps.current?.abort();
                setLocating(false);
                setHint("");
                void resolvePin({
                  latitude: pin.latitude,
                  longitude: pin.longitude,
                });
              }
        }
      />
      <p className={css.small}>
        Tap a spot or drag the pin. Moving the map does not change the selected
        coordinates.
      </p>
      <label className={css.field}>
        Worker starting address *
        <textarea
          name="workerStartingAddress"
          required
          minLength={5}
          maxLength={1000}
          value={address}
          disabled={disabled || resolving}
          placeholder={
            resolving
              ? "Finding the address for this pin…"
              : "Address for the selected map pin"
          }
          onChange={(event) => {
            gps.current?.abort();
            setLocating(false);
            const value = event.target.value;
            setAddress(value);
            callback.current(
              pinRef.current && value.trim().length >= 5
                ? { ...pinRef.current, address: value.trim() }
                : undefined,
            );
          }}
        />
      </label>
      {(locating || resolving) && (
        <p role="status" className={css.small}>
          {resolving ? "Finding address…" : "Finding your current location…"}
        </p>
      )}
      {hint && <p className={css.small}>{hint}</p>}
      <p className={css.notice}>
        Use my location locks this starting pin and accepts the request. Routing
        and live movement begin when you choose Start this service.
      </p>
    </section>
  );
}
