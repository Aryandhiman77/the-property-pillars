import assert from "node:assert/strict";
import { test } from "node:test";
import {
  reusableSiteGps,
  siteGpsPolicy,
  siteLocationCacheVersion,
  canAutoSaveSiteAddress,
} from "../src/features/location/site-location-policy";
import {
  readGuestLocationAddress,
  guestLocationAddressKey,
} from "../src/features/location/location-address";
test("browsing can restore approximate GPS while rejecting stale, invalid and kilometre-wide fixes", () => {
  const now = Date.now(),
    point = {
      latitude: 30.3365,
      longitude: 76.8666,
      accuracy: 8,
      deviceAt: now,
    };
  assert(reusableSiteGps(point, siteLocationCacheVersion, now));
  assert(!reusableSiteGps(point, undefined, now));
  assert(
    reusableSiteGps({ ...point, accuracy: 135 }, siteLocationCacheVersion, now),
  );
  assert(
    !reusableSiteGps(
      { ...point, accuracy: 10000 },
      siteLocationCacheVersion,
      now,
    ),
  );
  assert(
    !reusableSiteGps(
      { ...point, deviceAt: now - 60001 },
      siteLocationCacheVersion,
      now,
    ),
  );
  assert(
    !reusableSiteGps(
      { ...point, deviceAt: undefined },
      siteLocationCacheVersion,
      now,
    ),
  );
  assert(
    !reusableSiteGps(
      { ...point, latitude: NaN },
      siteLocationCacheVersion,
      now,
    ),
  );
  assert.equal(siteGpsPolicy.enableHighAccuracy,false);
  assert.equal(siteGpsPolicy.allowApproximate,true);
  assert((siteGpsPolicy.gpsTimeoutMs??0)<=8000);
});
test("approximate browsing coordinates never qualify as an automatic exact address", () => {
  const point = { latitude: 30.3365, longitude: 76.8666, accuracy: 8 };
  assert(canAutoSaveSiteAddress(point));
  assert(canAutoSaveSiteAddress({ ...point, accuracy: 50 }));
  assert(!canAutoSaveSiteAddress({ ...point, accuracy: 135 }));
  assert(!canAutoSaveSiteAddress({ ...point, accuracy: 1000 }));
  assert(!canAutoSaveSiteAddress({ ...point, latitude: NaN }));
});
test("guest draft retains usable approximate pickup but rejects kilometre-wide locations", (t) => {
  const draft = {
    latitude: 30.3365,
    longitude: 76.8666,
    accuracy: 135,
    addressLine1: "",
    addressLine2: "",
    city: "Test city",
    state: "Test state",
    countryCode: "IN",
    postalCode: "133001",
  };
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  let value = JSON.stringify(draft);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) =>
        key === guestLocationAddressKey ? value : null,
    },
  });
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  assert.equal(readGuestLocationAddress()?.accuracy, 135);
  value = JSON.stringify({ ...draft, accuracy: 1001 });
  assert.equal(readGuestLocationAddress(), null);
  value = JSON.stringify({ ...draft, accuracy: 8 });
  assert.equal(readGuestLocationAddress()?.accuracy, 8);
});
