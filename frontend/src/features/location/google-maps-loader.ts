/** Load the browser SDK once, including across React Strict Mode remounts. */
let sdk: Promise<typeof google.maps> | undefined;
export const GOOGLE_MAPS_FAILURE = "tpp:google-maps-failure";

type MapsWindow = Window & {
  __tppGoogleMapsReady?: () => void;
  gm_authFailure?: () => void;
};

export function loadGoogleMaps(key: string): Promise<typeof google.maps> {
  if (sdk) return sdk;
  if (!key.trim()) return Promise.reject(new Error("Google Maps is not configured."));
  sdk = new Promise((resolve, reject) => {
    const host = window as MapsWindow;
    const previousFailure = host.gm_authFailure;
    let finished = false;
    const timer = window.setTimeout(() => fail(), 20000);
    const fail = () => {
      window.clearTimeout(timer);
      window.dispatchEvent(new Event(GOOGLE_MAPS_FAILURE));
      if (!finished) {
        finished = true;
        reject(new Error("Google Maps could not load."));
      }
    };
    host.gm_authFailure = () => {
      fail();
      previousFailure?.();
    };
    const ready = () => {
      window.clearTimeout(timer);
      if (finished) return;
      finished = true;
      resolve(google.maps);
    };
    if (typeof google !== "undefined" && typeof google.maps?.importLibrary === "function") {
      ready();
      return;
    }
    host.__tppGoogleMapsReady = ready;
    const script = document.createElement("script");
    script.id = "tpp-google-maps-sdk";
    script.async = true;
    script.src = "https://maps.googleapis.com/maps/api/js?" + new URLSearchParams({
      key, v: "weekly", loading: "async", callback: "__tppGoogleMapsReady",
    });
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return sdk;
}
