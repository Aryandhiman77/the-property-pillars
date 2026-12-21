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
  enableHighAccuracy?: boolean;
  gpsTargetAccuracy?: number;
  gpsMaxAccuracy?: number;
  gpsMaxAge?: number;
  gpsTrackingMaxAccuracy?: number;
  allowApproximate?: boolean;
  gpsTimeoutMs?: number;
  gpsSettleMs?: number;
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
  geolocation = globalThis.navigator?.geolocation,
): Promise<ServiceFix> {
  return new Promise((resolve, reject) => {
    if (!geolocation) {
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
    let settle: ReturnType<typeof setTimeout> | undefined;
    const timeoutMs = policy.gpsTimeoutMs ?? 12000;
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(settle);
      if (watch !== undefined) { geolocation.clearWatch(watch); watch = undefined; }
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(best!);
    };
    const abort = () => finish(new DOMException("Cancelled", "AbortError"));
    // Native GPS timeouts exclude time spent answering the permission prompt.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startDeadline = () => { timer ??= setTimeout(() => {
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
    }, timeoutMs); };
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const receive = (position: GeolocationPosition) => {
          if (done) return;
          startDeadline();
          const c = position.coords;
          if (
            !Number.isFinite(position.timestamp) ||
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
          else if (!settle && best.accuracy <= (policy.gpsMaxAccuracy ?? 50)) {
            settle = setTimeout(() => {
              settle = undefined;
              if (best && Date.now() - best.deviceAt <= (policy.gpsMaxAge ?? 60000)) finish();
            }, policy.gpsSettleMs ?? (best.accuracy <= 50 ? 1200 : 3000));
          }
        };
      const failed = (error: GeolocationPositionError) => {
          lastFailureCode = error.code;
          if (error.code !== 1) {
            if (error.code === 3 && !best) { finish(new ServiceGpsError("Location pickup timed out. Try Use my location again or select the pin on the map.", undefined, 3)); return; }
            startDeadline();
          }
          if (error.code === 1)
            finish(
              new ServiceGpsError(
                "Location access is blocked. Allow location access in your browser to start live sharing. Your saved location has not changed.",
                undefined,
                1,
              ),
            );
        };
      const options = {enableHighAccuracy: policy.enableHighAccuracy ?? true, timeout: timeoutMs, maximumAge: 0};
      watch = geolocation.watchPosition(receive, failed, options);
      // A direct acquisition also works on browsers where the watch starts slowly.
      if (!done) geolocation.getCurrentPosition?.(receive, failed, options);
      if (done && watch !== undefined) geolocation.clearWatch(watch);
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
