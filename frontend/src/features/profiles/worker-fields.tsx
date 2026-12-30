"use client";

import { MaterialInput, MaterialSelect } from "@/components/ui/material-fields";
import { LocationCurrency } from "@/components/ui/location-currency";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "@/lib/api/client";
import {
  googleMapsCoordinates,
  googleMapsPinUrl,
} from "@/features/location/precise-location";
import { GoogleWorkMap } from "./google-work-map";
import {
  FreeWorkPinEditor,
  type WorkLocationPoint,
} from "./free-work-pin-editor";
import type { Values } from "./controls";
import styles from "./profiles.module.css";
import {workerPrimaryRateTypes} from "@the-property-pillar/contracts";

export function WorkerRate({
  values,
  errors = {},
  change,
}: {
  values: Values;
  errors?: Record<string, string>;
  change: (key: string, value: unknown) => void;
}) {
  const error = [errors.rate, errors.currency, errors.rateType]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      className={`${styles.field} ${styles.workerRate}`}
      id="profile-field-rate"
      data-incomplete={Boolean(error)||undefined}
    >
      <label htmlFor="worker-rate">
        Rate amount <span aria-hidden="true">*</span>
      </label>
      <div className={styles.workerRateControl}>
        <LocationCurrency editable
          value={String(values.currency ?? "")}
          name="currency"
          onChange={value => {
            if (!values.currency || (!values.rate && !(Array.isArray(values.rates)&&values.rates.length)) || window.confirm("Apply "+value+" to the primary rate and all additional rates without converting any amounts?")) change("currency", value);
          }}
        />
        <MaterialInput
          id="worker-rate"
          aria-label="Rate amount"
          type="number"
          min={0}
          step="any"
          required
          placeholder="e.g. 1200"
          value={String(values.rate ?? "")}
          aria-invalid={Boolean(errors.rate || errors.currency)}
          aria-describedby={
            errors.rate || errors.currency ? "worker-rate-error" : undefined
          }
          onChange={(event) =>
            change(
              "rate",
              event.target.value === "" ? null : Number(event.target.value),
            )
          }
        />
        <MaterialSelect
          aria-label="Rate type"
          aria-invalid={Boolean(errors.rateType)}
          aria-describedby={errors.rateType ? "worker-rate-error" : undefined}
          value={String(values.rateType ?? "")}
          onChange={(event) => change("rateType", event.target.value || null)}
        >
          <option value="">Rate type</option>
          {workerPrimaryRateTypes.map(
            (type) => (
              <option key={type}>{type}</option>
            ),
          )}
        </MaterialSelect>
      </div>
      {error && (
        <small id="worker-rate-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

export function WorkerMap({
  link,
  onChange,
  draft,
  onDismissDraft,
  confirmed,
  onEdit,
  label,
}: {
  label?: string;
  link: unknown;
  onChange: (link: string) => void;
  draft?: WorkLocationPoint;
  onDismissDraft: () => void;
  confirmed: boolean;
  onEdit: (point: WorkLocationPoint) => void;
}) {
  const point = useMemo(() => googleMapsCoordinates(link), [link]);
  const [resolving, setResolving] = useState(false),
    [error, setError] = useState("");
  const pendingResolution = useRef<AbortController | null>(null);
  useEffect(() => {
    setResolving(false);
    setError("");
    return () => pendingResolution.current?.abort();
  }, [link]);
  const editingPoint: WorkLocationPoint | null | undefined =
    draft ?? (!confirmed ? point : undefined);
  if (editingPoint)
    return (
      <div className={styles.workerMap}>
        <FreeWorkPinEditor
          label={label}
          key={`${editingPoint.latitude},${editingPoint.longitude},${editingPoint.accuracy}`}
          point={editingPoint}
          onSelect={(pin) => onChange(googleMapsPinUrl(pin))}
          onClose={onDismissDraft}
        />
      </div>
    );
  if (!point)
    return (
      <div className={styles.workerMap}>
        <p className={styles.mapLocationNote}>
          Use your location or paste a Google Maps pin link to choose your
          location on OpenMaps.
        </p>
        {typeof link === "string" && link.trim() && (
          <button
            type="button"
            disabled={resolving}
            onClick={async () => {
              pendingResolution.current?.abort();
              const controller = new AbortController();
              pendingResolution.current = controller;
              setResolving(true);
              setError("");
              try {
                const pin = await apiRequest<WorkLocationPoint>(
                  "/locations/resolve-pin",
                  { method: "POST", body: { link }, signal: controller.signal },
                );
                if (!controller.signal.aborted) onEdit(pin);
              } catch (e) {
                if (controller.signal.aborted) return;
                setError(
                  e instanceof Error
                    ? e.message
                    : "This Maps link could not be resolved.",
                );
              } finally {
                if (!controller.signal.aborted) setResolving(false);
              }
            }}
          >
            {resolving ? "Loading pin…" : "Open link on OpenMaps"}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    );
  return (
    <div className={styles.workerMap}>
      <GoogleWorkMap label={label} point={point} onEdit={() => onEdit(point)} />
      <a
        href={googleMapsPinUrl(point)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open location in Google Maps
      </a>
    </div>
  );
}
