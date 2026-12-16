"use client";
import { useState, type FormEvent } from "react";
import { useWorkerTracking } from "./worker-tracking-context";
import { locationTestingEnabled } from "./location-testing";
import styles from "./worker-service-workspace.module.css";

export function WorkerTestLocation({
  serviceId,
  started,
  point,
}: {
  serviceId: string;
  started: boolean;
  point?: { latitude: number; longitude: number };
}) {
  const sharing = useWorkerTracking();
  const [draft, setDraft] = useState<{ latitude: string; longitude: string }>(),
    [error, setError] = useState("");
  const latitude = draft?.latitude ?? (point ? String(point.latitude) : "");
  const longitude = draft?.longitude ?? (point ? String(point.longitude) : "");
  const manual = sharing.testLocation?.serviceId === serviceId;
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lat = Number(latitude),
      lng = Number(longitude);
    if (
      !latitude.trim() ||
      !longitude.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      setError("Enter latitude from -90 to 90 and longitude from -180 to 180.");
      return;
    }
    setError("");
    sharing.setTestLocation({ serviceId, latitude: lat, longitude: lng });
  }
  if (!locationTestingEnabled) return null;
  return (
    <form
      className={styles.testEditor}
      onSubmit={apply}
      aria-label="Test worker location"
    >
      <div>
        <h3>Test worker location</h3>
        <p>
          Development testing only. Enter coordinates to move the worker on both
          maps.
        </p>
      </div>
      <div className={styles.testCoordinates}>
        <label>
          Latitude
          <input
            name="testLatitude"
            type="number"
            step="any"
            min={-90}
            max={90}
            required
            value={latitude}
            onChange={(event) =>
              setDraft({ latitude: event.target.value, longitude })
            }
          />
        </label>
        <label>
          Longitude
          <input
            name="testLongitude"
            type="number"
            step="any"
            min={-180}
            max={180}
            required
            value={longitude}
            onChange={(event) =>
              setDraft({ latitude, longitude: event.target.value })
            }
          />
        </label>
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <div className={styles.testActions}>
        <button
          type="submit"
          className={styles.outline}
          disabled={!started || sharing.serviceId !== serviceId}
        >
          Update test location
        </button>
        {manual && (
          <button
            type="button"
            className={styles.outline}
            onClick={() => {
              setDraft(undefined);
              setError("");
              sharing.setTestLocation(undefined);
            }}
          >
            Use device GPS
          </button>
        )}
      </div>
      <small role="status">
        {!started
          ? "Start this service before applying test coordinates."
          : manual
            ? "Manual test mode is on. Device GPS will not overwrite these coordinates."
            : "Device GPS is active. Apply coordinates to switch to manual test mode."}
      </small>
    </form>
  );
}
