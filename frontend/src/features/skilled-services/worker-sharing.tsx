"use client";
import { useWorkerTracking } from "./worker-tracking-context";
import css from "./services.module.css";

export function WorkerSharing({ serviceId }: { serviceId: string }) {
  const sharing = useWorkerTracking();
  const enabled = sharing.serviceId === serviceId;
  return (
    <div className={css.notice}>
      <strong>
        {enabled
          ? "Location sharing authorized on this device"
          : "GPS sharing is not active on this device"}
      </strong>
      <p>
        {enabled
          ? sharing.message || "Waiting for your device location…"
          : "Start GPS sharing or select your starting pin on the map."}
      </p>
      <p className={css.small}>
        Switching tabs keeps sharing enabled. Your browser may delay GPS updates
        while suspended; the last received time stays visible. You can stop
        sharing at any time.
      </p>
    </div>
  );
}
