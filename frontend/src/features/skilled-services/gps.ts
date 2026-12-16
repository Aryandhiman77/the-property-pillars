export type ServiceFix = {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  deviceAt: number;
  sequence: number;
};
export type GpsPolicy = {
  gpsTargetAccuracy?: number;
  gpsMaxAccuracy?: number;
  gpsMaxAge?: number;
  gpsTrackingMaxAccuracy?: number;
  allowApproximate?: boolean;
};
/** Start live updates from a usable measured position, then refine continuously. */
export function liveTrackingGpsPolicy(policy: GpsPolicy = {}): GpsPolicy {
  return {...policy, allowApproximate: true, gpsMaxAge: Math.min(policy.gpsMaxAge ?? 30000, 30000)};
}
export class ServiceGpsError extends Error {
  constructor(
    message: string,
    readonly candidate?: ServiceFix,
    readonly code?: number,
  ) {
    super(message);
  }
}
export function acquireServiceLocation(
  policy: GpsPolicy = {},
  signal?: AbortSignal,
): Promise<ServiceFix> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(
        new ServiceGpsError(
          "GPS is unavailable on this device. Your saved location has not changed.",
        ),
      );
      return;
    }
    if (signal?.aborted) {
      reject(new DOMException("Cancelled", "AbortError"));
      return;
    }
    let watch: number | undefined,
      best: ServiceFix | undefined,
      lastFailureCode: number | undefined,
      done = false;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(best!);
    };
    const abort = () => finish(new DOMException("Cancelled", "AbortError"));
    const timer = setTimeout(() => {
      if (
        best &&
        (policy.allowApproximate || best.accuracy <= (policy.gpsMaxAccuracy ?? 50)) &&
        Date.now() - best.deviceAt <= (policy.gpsMaxAge ?? 60000)
      )
        finish();
      else
        finish(
          new ServiceGpsError(
            best
              ? `Your device location is currently accurate to about ±${Math.ceil(best.accuracy)} m. Turn on precise location and retry. Your saved location has not changed.`
              : "A device location could not be obtained. Retry after checking location access. Your saved location has not changed.",
            best,
            lastFailureCode ?? 3,
          ),
        );
    }, 20000);
    signal?.addEventListener("abort", abort, { once: true });
    try {
      watch = navigator.geolocation.watchPosition(
        (position) => {
          const c = position.coords;
          if (
            Date.now() - position.timestamp > (policy.gpsMaxAge ?? 60000) ||
            position.timestamp > Date.now() + 1000 ||
            !Number.isFinite(c.accuracy) ||
            !Number.isFinite(c.latitude) ||
            !Number.isFinite(c.longitude) ||
            Math.abs(c.latitude) > 90 ||
            Math.abs(c.longitude) > 180 ||
            c.accuracy <= 0
          )
            return;
          const fix = {
            latitude: c.latitude,
            longitude: c.longitude,
            accuracy: c.accuracy,
            speed: c.speed,
            heading: c.heading,
            deviceAt: position.timestamp,
            sequence: 1,
          };
          if (
            !best ||
            Date.now() - best.deviceAt > (policy.gpsMaxAge ?? 60000) ||
            fix.accuracy < best.accuracy
          )
            best = fix;
          if (policy.allowApproximate || best.accuracy <= (policy.gpsTargetAccuracy ?? 20)) finish();
        },
        (error) => {
          lastFailureCode = error.code;
          if (error.code === 1)
            finish(
              new ServiceGpsError(
                "Location access is blocked. Allow location access in your browser to start live sharing. Your saved location has not changed.",
                undefined,
                1,
              ),
            );
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
      );
      if (done && watch !== undefined) navigator.geolocation.clearWatch(watch);
    } catch (error) {
      finish(
        error instanceof Error
          ? error
          : new ServiceGpsError(
              "Location could not be read. Please retry. Your saved location has not changed.",
            ),
      );
    }
  });
}
