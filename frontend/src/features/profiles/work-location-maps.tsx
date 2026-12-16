"use client";

import { ServiceMap } from "@/features/skilled-services/service-map";
import type { WorkLocationPoint } from "./free-work-pin-editor";
import styles from "./profiles.module.css";

/** Editing is entirely on OpenFreeMap. Google is mounted only by the confirmed preview. */
export function WorkLocationMaps({
  point,
  onSelect,
}: {
  point: WorkLocationPoint;
  onSelect: (point: WorkLocationPoint) => void;
}) {
  return (
    <div
      className={styles.workLocationMaps}
      data-latitude={point.latitude}
      data-longitude={point.longitude}
    >
      <section
        aria-label="OpenMaps location picker"
        className={styles.workMapFrame}
      >
        <ServiceMap
          point={point}
          editablePoint
          onSelect={onSelect}
          styleUrl="https://tiles.openfreemap.org/styles/liberty"
        />
      </section>
      <small className={styles.workMapAttribution}>
        <a
          href="https://openfreemap.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenFreeMap
        </a>
        {" · "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      </small>
    </div>
  );
}
