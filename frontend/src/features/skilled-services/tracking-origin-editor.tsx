"use client";
import { useEffect, useRef, useState } from "react";
import type { ServiceTrackingSnapshot } from "@the-property-pillar/contracts";
import { apiRequest } from "@/lib/api/client";
import {
  acquireServiceLocation,
  liveTrackingGpsPolicy,
  type ServiceFix,
} from "./gps";
import { ServiceMap } from "./service-map";
import css from "./services.module.css";

type Pin = { latitude: number; longitude: number };
export type TrackingOrigin = { pin: Pin; fix?: ServiceFix };
export function TrackingOriginEditor({
  serviceId,
  value,
  onChange,
  disabled,
}: {
  serviceId: string;
  value?: TrackingOrigin;
  onChange: (value: TrackingOrigin) => void;
  disabled: boolean;
}) {
  const [locating, setLocating] = useState(false),
    [hint, setHint] = useState("");
  const controller = useRef<AbortController | undefined>(undefined),
    callback = useRef(onChange),
    latest = useRef(value),
    edited = useRef(false);
  callback.current = onChange;
  latest.current = value;
  const locate = () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    edited.current = false;
    setLocating(true);
    setHint("");
    void acquireServiceLocation(liveTrackingGpsPolicy(), current.signal)
      .then((fix) => {
        if (!current.signal.aborted)
          callback.current({
            pin: { latitude: fix.latitude, longitude: fix.longitude },
            fix,
          });
      })
      .catch(() => {
        if (!current.signal.aborted)
          setHint(
            "Tap the map or drag the pin to choose your starting location.",
          );
      })
      .finally(() => {
        if (!current.signal.aborted) setLocating(false);
      });
  };
  useEffect(() => {
    let active = true;
    void apiRequest<ServiceTrackingSnapshot>(
      "/skilled-worker-services/" + serviceId + "/navigation",
    )
      .then((snapshot) => {
        const pin = snapshot.point ?? snapshot.selectedOrigin;
        if (active && pin && !latest.current && !edited.current)
          callback.current({
            pin: { latitude: pin.latitude, longitude: pin.longitude },
          });
      })
      .catch(() => {});
    locate();
    return () => {
      active = false;
      controller.current?.abort();
    };
    // This editor has one acquisition lifetime per open modal/service.
  }, [serviceId]);
  return (
    <div>
      <div className={css.actions}>
        <strong>Your starting location</strong>
        <button
          type="button"
          className={css.secondary}
          disabled={disabled || locating}
          onClick={locate}
        >
          {locating ? "Finding location…" : "Use my location"}
        </button>
      </div>
      <p className={css.small}>
        Tap the exact spot or drag the pin. Moving the map keeps the selected
        coordinates unchanged.
      </p>
      <ServiceMap
        point={
          value
            ? {
                ...value.pin,
                ...(value.fix ? { accuracy: value.fix.accuracy } : {}),
              }
            : undefined
        }
        editablePoint={!disabled}
        onSelect={
          disabled
            ? undefined
            : (pin) => {
                edited.current = true;
                controller.current?.abort();
                setLocating(false);
                setHint("");
                onChange({
                  pin: { latitude: pin.latitude, longitude: pin.longitude },
                });
              }
        }
      />
      {value?.fix && (
        <p className={css.small}>
          Device location · reported accuracy ±{Math.ceil(value.fix.accuracy)}{" "}
          m. Adjust the pin if needed.
        </p>
      )}
      {value && !value.fix && (
        <p className={css.small}>
          Selected map pin. It stays fixed until you move it or start GPS
          sharing.
        </p>
      )}
      {hint && <p className={css.small}>{hint}</p>}
    </div>
  );
}
