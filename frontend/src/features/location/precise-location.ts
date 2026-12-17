/** Request a fresh high-accuracy device position; coarse fixes never become the saved pin. */
export type PreciseLocation = {latitude: number; longitude: number; accuracy: number};

/** An approximate fix may seed a manual editor, but must not be saved automatically. */
export class LocationAccuracyError extends Error {
  constructor(message: string, readonly candidate: PreciseLocation) {
    super(message);
    this.name = "LocationAccuracyError";
  }
}

export function googleMapsPinUrl({latitude, longitude}: Pick<PreciseLocation, "latitude" | "longitude">) {
  return "https://www.google.com/maps/search/?" + new URLSearchParams({api: "1", query: `${latitude},${longitude}`});
}

/** Keep the displayed pin and camera on the saved coordinate, without address geocoding. */
export function googleMapsEmbedUrl({latitude, longitude}: Pick<PreciseLocation, "latitude" | "longitude">) {
  const coordinate = `${latitude},${longitude}`;
  return "https://maps.google.com/maps?" + new URLSearchParams({q: coordinate, ll: coordinate, z: "18", output: "embed"});
}

/** Google uses 256px zoom levels; MapLibre's Mercator camera uses 512px levels. */
export function googleMapsBackgroundUrl({latitude,longitude,zoom}:{latitude:number;longitude:number;zoom:number}){
  return "https://maps.google.com/maps?"+new URLSearchParams({ll:`${latitude},${longitude}`,z:String(Math.max(1,Math.min(21,Math.round(zoom)+1))),t:"m",output:"embed"});
}

export function googleMapsCoordinates(link: unknown) {
  try {
    const url = new URL(String(link ?? ""));
    if (url.protocol !== "https:" || !["www.google.com", "maps.google.com", "google.com"].includes(url.hostname)) return null;
    // A place's pin has priority over @lat,lng, which is only the camera centre.
    const decoded = decodeURIComponent(url.href);
    const match = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(decoded)
      ?? /^\s*(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\s*$/.exec(url.searchParams.get("query") ?? url.searchParams.get("q") ?? "")
      ?? /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(decoded);
    if (!match) return null;
    const latitude = Number(match[1]), longitude = Number(match[2]);
    return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? {latitude, longitude} : null;
  } catch {return null;}
}

export function preciseLocation({signal, geolocation, timeoutMs = 12000}: {
  signal?: AbortSignal;
  geolocation?: Pick<Geolocation, "watchPosition" | "clearWatch"> & Partial<Pick<Geolocation, "getCurrentPosition">>;
  timeoutMs?: number;
} = {}): Promise<PreciseLocation> {
  return new Promise((resolve, reject) => {
    const geo = geolocation ?? globalThis.navigator?.geolocation;
    if (!geo) {reject(new Error("Location is unavailable. Paste a Google Maps pin link instead.")); return;}
    if (signal?.aborted) {reject(new DOMException("Location request cancelled", "AbortError")); return;}
    let watch: number | undefined, finished = false, best: PreciseLocation | undefined, bestAt = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      clearTimeout(settle);
      clearTimeout(timer);
      if (watch !== undefined) { geo.clearWatch(watch); watch = undefined; }
      signal?.removeEventListener("abort", abort);
    };
    const complete = (error?: Error) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (error) reject(error);
      else resolve(best!);
    };
    const abort = () => complete(new DOMException("Location request cancelled", "AbortError"));
    // Start our refinement budget after a reading, not while permission is pending.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startDeadline = () => { timer ??= setTimeout(() => {
      if (best && best.accuracy <= 50 && Date.now() - bestAt <= 10000) complete();
      else complete(best
        ? new LocationAccuracyError(`Your device location is only accurate to about ±${Math.ceil(best.accuracy)} m. Enable precise location and retry outdoors, or paste a Google Maps pin link. The saved pin has not changed.`, best)
        : new Error("A fresh precise location could not be obtained. Enable precise location and retry, or paste a Google Maps pin link. The saved pin has not changed."));
    }, timeoutMs); };
    signal?.addEventListener("abort", abort, {once: true});
    try {
      const receive = ({coords, timestamp}: GeolocationPosition) => {
        if (finished || !Number.isFinite(timestamp) || Date.now() - timestamp > 10000 || timestamp - Date.now() > 1000) return;
        const {latitude, longitude, accuracy} = coords;
        if (![latitude, longitude, accuracy].every(Number.isFinite) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy <= 0) return;
        startDeadline();
        if (!best || Date.now() - bestAt > 10000 || accuracy < best.accuracy) {best = {latitude, longitude, accuracy}; bestAt = timestamp;}
        if (best.accuracy <= 20) complete();
        else if (!settle && best.accuracy <= 50) {
          settle = setTimeout(() => {
            settle = undefined;
            if (best && Date.now() - bestAt <= 10000) complete();
          }, 1200);
        }
      };
      const failed = (error: GeolocationPositionError) => {
        if (error.code !== 1) {
          if (error.code === 3 && !best) { complete(new Error("Location pickup timed out. Try again or select the pin on the map.")); return; }
          startDeadline();
        }
        if (error.code === 1) complete(new Error("Location permission was denied. Enable precise location in your browser/device settings, or paste a Google Maps pin link."));
        // Transient signal failures may recover before the overall deadline.
      };
      const options = {enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs};
      watch = geo.watchPosition(receive, failed, options);
      if (!finished) geo.getCurrentPosition?.(receive, failed, options);
      if (finished && watch !== undefined) geo.clearWatch(watch);
    } catch (error) {complete(error instanceof Error ? error : new Error("Location could not be obtained."));}
  });
}
