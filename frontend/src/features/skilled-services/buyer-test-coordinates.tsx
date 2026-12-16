"use client";
import { useState } from "react";
import { locationTestingEnabled } from "./location-testing";
import styles from "./worker-service-workspace.module.css";

export function BuyerTestCoordinates({
  point,
  radiusMeters = 300,
}: {
  point?: { latitude: number; longitude: number };
  radiusMeters?: number;
}) {
  const [message, setMessage] = useState("");
  if (!locationTestingEnabled || !point) return null;
  return (
    <section
      className={styles.testEditor}
      aria-label="Buyer destination coordinates"
    >
      <div>
        <h3>Buyer destination coordinates</h3>
        <p>
          Saved destination used by this map and the {radiusMeters} m arrival
          area. Copy these coordinates to test the worker’s arrival.
        </p>
      </div>
      <div className={styles.testCoordinates}>
        <label>
          Buyer latitude
          <input
            name="buyerTestLatitude"
            inputMode="decimal"
            readOnly
            value={point.latitude}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
        <label>
          Buyer longitude
          <input
            name="buyerTestLongitude"
            inputMode="decimal"
            readOnly
            value={point.longitude}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      </div>
      <div className={styles.testActions}>
        <button
          type="button"
          className={styles.outline}
          onClick={() => {
            if (!navigator.clipboard) {
              setMessage("Select the fields to copy coordinates.");
              return;
            }
            void navigator.clipboard
              .writeText(`${point.latitude}, ${point.longitude}`)
              .then(() => setMessage("Destination coordinates copied."))
              .catch(() =>
                setMessage("Select the fields to copy coordinates."),
              );
          }}
        >
          Copy coordinates
        </button>
      </div>
      {message && <small role="status">{message}</small>}
    </section>
  );
}
