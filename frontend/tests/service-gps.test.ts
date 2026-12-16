import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import {
  acquireServiceLocation,
  ServiceGpsError,
  liveTrackingGpsPolicy,
} from "../src/features/skilled-services/gps";
import { siteGpsPolicy } from "../src/features/location/site-location-policy";
const position = (accuracy: number) =>
  ({
    coords: {
      latitude: 30.73,
      longitude: 76.78,
      accuracy,
      speed: null,
      heading: null,
    },
    timestamp: Date.now(),
  }) as GeolocationPosition;
function install(
  t: TestContext,
  watch: (
    success: PositionCallback,
    error?: PositionErrorCallback | null,
    options?: PositionOptions,
  ) => number,
) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator"),
    cleared: number[] = [];
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      geolocation: {
        watchPosition: watch,
        clearWatch: (id: number) => cleared.push(id),
      },
    },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else Reflect.deleteProperty(globalThis, "navigator");
  });
  return cleared;
}
test("service GPS requests fresh high accuracy and stops its watcher after a good fix", async (t) => {
  let options: PositionOptions | undefined;
  const cleared = install(t, (success, _error, settings) => {
    options = settings;
    queueMicrotask(() => success(position(8)));
    return 7;
  });
  const result = await acquireServiceLocation();
  assert.equal(result.accuracy, 8);
  assert.deepEqual(options, {
    enableHighAccuracy: true,
    timeout: 20000,
    maximumAge: 0,
  });
  assert.deepEqual(cleared, [7]);
});

test("live sharing immediately uses a measured 114m reading without pretending it is precise", async(t)=>{
  let options:PositionOptions|undefined;
  const cleared=install(t,(success,_error,settings)=>{options=settings;queueMicrotask(()=>success(position(114)));return 21;});
  const fix=await acquireServiceLocation(liveTrackingGpsPolicy({gpsMaxAccuracy:50,gpsTrackingMaxAccuracy:250}));
  assert.equal(fix.accuracy,114);assert.equal(options?.enableHighAccuracy,true);assert.equal(options?.maximumAge,0);assert.deepEqual(cleared,[21]);
});

test("live sharing renders coarse coordinates with the actual uncertainty for pin correction",async(t)=>{
  for(const accuracy of [500,50000]) {
    install(t,success=>{queueMicrotask(()=>success(position(accuracy)));return 22;});
    const fix=await acquireServiceLocation(liveTrackingGpsPolicy());
    assert.equal(fix.accuracy,accuracy);
    assert.equal(fix.latitude,30.73);
  }
});

test("live sharing refuses a stale GPS observation even when its accuracy is excellent",async(t)=>{
  t.mock.timers.enable({apis:["setTimeout"]});let send:PositionCallback=()=>{};install(t,success=>{send=success;return 23});
  const pending=acquireServiceLocation(liveTrackingGpsPolicy({gpsMaxAge:60000}));const rejected=assert.rejects(pending,ServiceGpsError);
  send({...position(8),timestamp:Date.now()-45000});t.mock.timers.tick(20000);await rejected;
});

test("blocked live GPS access is explained without suggesting a new normal enquiry",async(t)=>{
  install(t,(_success,error)=>{queueMicrotask(()=>error?.({code:1,message:"Denied",PERMISSION_DENIED:1,POSITION_UNAVAILABLE:2,TIMEOUT:3}));return 24});
  await assert.rejects(acquireServiceLocation(liveTrackingGpsPolicy()),error=>error instanceof ServiceGpsError&&error.code===1&&error.message.includes("browser")&&!error.message.includes("normal enquiry"));
});
test("poor GPS is a labelled candidate, never an automatically confirmed location", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let send: PositionCallback = () => {};
  const cleared = install(t, (success) => {
    send = success;
    return 9;
  });
  const pending = acquireServiceLocation();
  const rejection = assert.rejects(
    pending,
    (error) =>
      error instanceof ServiceGpsError && error.candidate?.accuracy === 135,
  );
  send(position(135));
  t.mock.timers.tick(20000);
  await rejection;
  assert.deepEqual(cleared, [9]);
});
test("closing the confirmation flow cancels GPS without leaving a watcher", async (t) => {
  const cleared = install(t, () => 11),
    controller = new AbortController(),
    pending = acquireServiceLocation({}, controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.deepEqual(cleared, [11]);
});

test("stale cached positions cannot confirm a service location", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let send: PositionCallback = () => {};
  const cleared = install(t, (success) => {
    send = success;
    return 12;
  });
  const pending = acquireServiceLocation(),
    rejected = assert.rejects(pending, ServiceGpsError);
  send({ ...position(5), timestamp: Date.now() - 120000 });
  t.mock.timers.tick(20000);
  await rejected;
  assert.deepEqual(cleared, [12]);
});

test("a synchronous browser location failure rejects and clears the acquisition timer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  install(t, () => {
    throw new Error("Location provider unavailable");
  });
  await assert.rejects(
    acquireServiceLocation(),
    /Location provider unavailable/,
  );
  t.mock.timers.tick(20000);
});
test("website discovery keeps a usable approximate reading with its real accuracy", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let send: PositionCallback = () => {};
  install(t, (success) => {
    send = success;
    return 15;
  });
  const pending = acquireServiceLocation(siteGpsPolicy);
  send(position(135));
  t.mock.timers.tick(20000);
  assert.equal((await pending).accuracy, 135);
});
test("website discovery still refuses kilometre-wide readings", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let send: PositionCallback = () => {};
  install(t, (success) => {
    send = success;
    return 17;
  });
  const pending = acquireServiceLocation(siteGpsPolicy),
    rejected = assert.rejects(
      pending,
      (error) =>
        error instanceof ServiceGpsError && error.candidate?.accuracy === 5000,
    );
  send(position(5000));
  t.mock.timers.tick(20000);
  await rejected;
});
test("GPS preserves device-provider failures so the UI can explain missing pickup", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  install(t, (_ok, fail) => {
    queueMicrotask(() =>
      fail?.({
        code: 2,
        message: "Unavailable",
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      }),
    );
    return 18;
  });
  const pending = acquireServiceLocation(siteGpsPolicy),
    rejected = assert.rejects(
      pending,
      (error) =>
        error instanceof ServiceGpsError &&
        error.code === 2 &&
        !error.candidate,
    );
  await Promise.resolve();
  t.mock.timers.tick(20000);
  await rejected;
});
test("website GPS waits for fresh valid coordinates instead of accepting an old or invalid fix", async (t) => {
  let send: PositionCallback = () => {};
  install(t, (success) => {
    send = success;
    return 16;
  });
  const pending = acquireServiceLocation(siteGpsPolicy);
  send({ ...position(5), timestamp: Date.now() - 45000 });
  send({ ...position(5), coords: { ...position(5).coords, latitude: NaN } });
  send(position(8));
  assert.equal((await pending).accuracy, 8);
});
