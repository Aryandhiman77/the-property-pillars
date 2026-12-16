import type { ServiceFix } from "./gps";
export type LocationStreamState = {
  phase: "locating" | "live" | "reconnecting" | "permission";
  updatedAt?: number;
  accuracy?: number;
};

/** A watcher handles movement; fresh standard-accuracy reads keep stationary
 * devices current. A trailing queue retains sensor changes during an in-flight
 * send. Device timestamps are always preserved, never synthesized. */
export function runLocationStream({
  geo,
  send,
  report,
  interval = 2000,
}: {
  geo: Geolocation;
  send: (fix: ServiceFix) => Promise<void>;
  report: (state: LocationStreamState) => void;
  interval?: number;
}) {
  let active = true,
    denied = false,
    watch: number | undefined,
    pending: ServiceFix | undefined,
    inFlight = false,
    reading = false,
    readAt = 0,
    lastObservation = 0,
    lastSend = 0,
    sequence = 0;
  let queued: ReturnType<typeof setTimeout> | undefined;
  const options: PositionOptions = {
    enableHighAccuracy: false,
    maximumAge: 0,
    timeout: 7000,
  };
  const stopWatch = () => {
    if (watch !== undefined) {
      geo.clearWatch(watch);
      watch = undefined;
    }
  };
  function flush() {
    if (!active || denied || inFlight || !pending) return;
    clearTimeout(queued);
    const delay = Math.max(0, 750 - (Date.now() - lastSend));
    if (delay) {
      queued = setTimeout(flush, delay);
      return;
    }
    const fix = pending;
    pending = undefined;
    if (Date.now() - fix.deviceAt > 30000) return;
    inFlight = true;
    lastSend = Date.now();
    sequence = Math.max(sequence + 1, Date.now() * 1000);
    void send({ ...fix, sequence })
      .then(() => {
        if (active)
          report({
            phase: "live",
            updatedAt: Date.now(),
            accuracy: fix.accuracy,
          });
      })
      .catch(() => {
        if (!active) return;
        report({ phase: "reconnecting" });
        if (!pending || pending.deviceAt < fix.deviceAt) pending = fix;
      })
      .finally(() => {
        inFlight = false;
        if (active && pending)
          queued = setTimeout(flush, Math.max(750, interval));
      });
  }
  function receive(position: GeolocationPosition) {
    if (!active || denied) return;
    const c = position.coords;
    if (
      ![c.latitude, c.longitude, c.accuracy, position.timestamp].every(
        Number.isFinite,
      ) ||
      Math.abs(c.latitude) > 90 ||
      Math.abs(c.longitude) > 180 ||
      c.accuracy <= 0 ||
      Date.now() - position.timestamp > 30000 ||
      position.timestamp > Date.now() + 1000
    )
      return;
    lastObservation = Date.now();
    const fix = {
      latitude: c.latitude,
      longitude: c.longitude,
      accuracy: c.accuracy,
      speed:
        c.speed !== null &&
        Number.isFinite(c.speed) &&
        c.speed >= 0 &&
        c.speed <= 80
          ? c.speed
          : null,
      heading:
        c.heading !== null &&
        Number.isFinite(c.heading) &&
        c.heading >= 0 &&
        c.heading <= 360
          ? c.heading
          : null,
      deviceAt: position.timestamp,
      sequence: 1,
    };
    if (!pending || fix.deviceAt >= pending.deviceAt) pending = fix;
    flush();
  }
  function failed(error: GeolocationPositionError) {
    if (!active) return;
    if (error.code === 1) {
      denied = true;
      pending = undefined;
      stopWatch();
      report({ phase: "permission" });
    } else report({ phase: "locating" });
  }
  function watchPosition() {
    if (!active || denied || watch !== undefined) return;
    try {
      watch = geo.watchPosition(receive, failed, options);
      if (!active || denied) stopWatch();
    } catch {
      report({ phase: "locating" });
    }
  }
  function refresh() {
    if (!active || denied) return;
    if (lastObservation && Date.now() - lastObservation > 12000) {
      stopWatch();
      watchPosition();
    } else watchPosition();
    if (reading && Date.now() - readAt < 8000) return;
    reading = true;
    readAt = Date.now();
    try {
      geo.getCurrentPosition(
        (position) => {
          reading = false;
          receive(position);
        },
        (error) => {
          reading = false;
          failed(error);
        },
        options,
      );
    } catch {
      reading = false;
      report({ phase: "locating" });
    }
    flush();
  }
  report({ phase: "locating" });
  watchPosition();
  refresh();
  const timer = setInterval(refresh, Math.max(1000, Math.min(3000, interval)));
  return {
    refresh,
    permission(state: PermissionState) {
      denied = state === "denied";
      if (denied) {
        stopWatch();
        pending = undefined;
        report({ phase: "permission" });
      } else refresh();
    },
    stop() {
      active = false;
      pending = undefined;
      stopWatch();
      clearInterval(timer);
      clearTimeout(queued);
    },
  };
}
