import assert from "node:assert/strict";
import {test} from "node:test";
import {googleMapsCoordinates, googleMapsEmbedUrl, googleMapsPinUrl, googleMapsBackgroundUrl, LocationAccuracyError, preciseLocation} from "./precise-location";

function sensor() {
  let success: PositionCallback, failure: PositionErrorCallback | null | undefined;
  const cleared: number[] = [];
  let options: PositionOptions | undefined;
  const geolocation = {
    watchPosition(ok: PositionCallback, fail?: PositionErrorCallback | null, settings?: PositionOptions) {success = ok; failure = fail; options = settings; return 7;},
    clearWatch(id: number) {cleared.push(id);},
  };
  return {geolocation, cleared, get options() {return options;},
    fix(accuracy: number, latitude = 30.33653203672225, timestamp = Date.now()) {
      success({coords: {latitude, longitude: 76.86662660897655, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null}, timestamp} as GeolocationPosition);
    },
    deny() {failure?.({code: 1, message: "Denied"} as GeolocationPositionError);},
  };
}

test("a coarse first fix cannot become the saved pin; a fresh accurate fix replaces it", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation: gps.geolocation, timeoutMs: 1000});
  assert.deepEqual(gps.options, {enableHighAccuracy: true, maximumAge: 0, timeout: 1000});
  gps.fix(400, 30.34);
  assert.equal(gps.cleared.length, 0);
  gps.fix(8);
  const pin = await pending;
  assert.equal(pin.latitude, 30.33653203672225);
  assert.equal(pin.longitude, 76.86662660897655);
  assert.deepEqual(gps.cleared, [7]);
  const link = new URL(googleMapsPinUrl(pin));
  assert.equal(link.searchParams.get("api"), "1");
  assert.equal(link.searchParams.get("query"), "30.33653203672225,76.86662660897655");
  assert.deepEqual(googleMapsCoordinates(link.href), {latitude: pin.latitude, longitude: pin.longitude});
});

test("a 400m-only signal is rejected instead of silently replacing the existing pin", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation: gps.geolocation, timeoutMs: 25});
  gps.fix(400);
  await assert.rejects(pending, /±400 m.*saved pin has not changed/);
  assert.deepEqual(gps.cleared, [7]);
});

test("a 135m fix is exposed only as a manual-editor candidate, not a successful precise result", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation:gps.geolocation, timeoutMs:25});
  gps.fix(135);
  await assert.rejects(pending, error=>{
    assert(error instanceof LocationAccuracyError);
    assert.deepEqual(error.candidate,{latitude:30.33653203672225,longitude:76.86662660897655,accuracy:135});
    return true;
  });
  assert.deepEqual(gps.cleared,[7]);
});

test("an editable profile pin waits for a precise reading instead of accepting an approximate first fix", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation: gps.geolocation});
  gps.fix(1, 30.34, Date.now() - 60000);
  assert.deepEqual(gps.cleared, []);
  gps.fix(149);
  assert.deepEqual(gps.cleared, []);
  gps.fix(12);
  const pin = await pending;
  assert.equal(pin.accuracy, 12);
  assert.equal(googleMapsCoordinates(googleMapsPinUrl(pin))?.latitude, pin.latitude);
  assert.deepEqual(gps.cleared, [7]);
});

test("at the deadline the best usable fix wins, not the last poorer reading", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation: gps.geolocation, timeoutMs: 25});
  gps.fix(35);gps.fix(400, 30.34);
  assert.equal((await pending).accuracy, 35);
});

test("the deadline accepts a fresh 50m fix but rejects a reading outside that accuracy limit", async () => {
  const usable = sensor(), accepted = preciseLocation({geolocation: usable.geolocation, timeoutMs: 25});
  usable.fix(50);
  assert.equal((await accepted).accuracy, 50);
  const coarse = sensor(), rejected = preciseLocation({geolocation: coarse.geolocation, timeoutMs: 25});
  coarse.fix(51);
  await assert.rejects(rejected, /saved pin has not changed/);
  assert.deepEqual(coarse.cleared, [7]);
});

test("stale and invalid coordinates cannot outrank a fresh device fix", async () => {
  const gps = sensor(), pending = preciseLocation({geolocation: gps.geolocation, timeoutMs: 1000});
  gps.fix(1, 30.34, Date.now() - 60000);gps.fix(1, 95);gps.fix(10);
  assert.equal((await pending).latitude, 30.33653203672225);
});

test("permission denial and unmount cancellation stop the location watch", async () => {
  const gps = sensor(), denied = preciseLocation({geolocation: gps.geolocation});
  gps.deny();await assert.rejects(denied, /permission was denied/);
  assert.deepEqual(gps.cleared, [7]);
  const abort = new AbortController(), second = sensor(), pending = preciseLocation({geolocation: second.geolocation, signal: abort.signal});
  abort.abort();await assert.rejects(pending, {name: "AbortError"});assert.deepEqual(second.cleared, [7]);
});

test("Google place pin wins over the map camera centre; invalid hosts and ranges are rejected", () => {
  assert.deepEqual(googleMapsCoordinates("https://www.google.com/maps/place/Office/@30.34,76.87,17z/data=!3d30.33653203672225!4d76.86662660897655"), {latitude: 30.33653203672225, longitude: 76.86662660897655});
  assert.equal(googleMapsCoordinates("https://example.com/maps?q=30,76"), null);
  assert.equal(googleMapsCoordinates("https://www.google.com/maps?q=95,76"), null);
});

test("Google preview and external link follow the exact saved pin when the location changes", () => {
  for (const pin of [{latitude: 30.33653203672225, longitude: 76.86662660897655}, {latitude: -33.8688197, longitude: 151.2092955}]) {
    const embed = new URL(googleMapsEmbedUrl(pin));
    const coordinate = `${pin.latitude},${pin.longitude}`;
    assert.equal(embed.origin, "https://maps.google.com");
    assert.equal(embed.searchParams.get("q"), coordinate);
    assert.equal(embed.searchParams.get("ll"), coordinate);
    assert.equal(embed.searchParams.get("output"), "embed");
    assert.equal(new URL(googleMapsPinUrl(pin)).searchParams.get("query"), coordinate);
  }
});

test("Google background shares the free camera and converts its 512px zoom without a second pin",()=>{
  const view={latitude:30.33653203672225,longitude:76.86662660897655,zoom:17};
  const url=new URL(googleMapsBackgroundUrl(view));
  assert.equal(url.searchParams.get("ll"),`${view.latitude},${view.longitude}`);
  assert.equal(url.searchParams.get("z"),"18");assert.equal(url.searchParams.has("q"),false);
  assert.equal(new URL(googleMapsBackgroundUrl({...view,zoom:16})).searchParams.get("z"),"17");
});
