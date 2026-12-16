import assert from "node:assert/strict";
import { test } from "node:test";
import {
  photonAddress,
  createReverseAddressLookup,
  resolvePostalAddress,
} from "../src/locations/reverse-address.js";
const payload = {
  features: [
    {
      properties: {
        street: "Example Road",
        housenumber: "7-A",
        district: "Test Sector",
        city: "Ambala",
        state: "Haryana",
        countrycode: "in",
        postcode: "133001",
      },
      geometry: { coordinates: [1, 2] },
    },
  ],
};
test("address suggestions normalize country and street without replacing the requested map point", () => {
  const address = photonAddress(payload)!;
  assert.equal(address.addressLine1, "7-A, Example Road");
  assert.equal(address.countryCode, "IN");
  assert.equal(address.postalCode, "133001");
  assert(!Object.hasOwn(address, "latitude"));
  assert(!Object.hasOwn(address, "longitude"));
  assert.equal(photonAddress({ features: [] }), undefined);
});
test("reverse-address lookup deduplicates requests, caches labels and sends only coordinates", async () => {
  let calls = 0;
  const lookup = createReverseAddressLookup((async (
    input: RequestInfo | URL,
  ) => {
    calls++;
    const url = new URL(String(input));
    assert.equal(url.hostname, "photon.komoot.io");
    assert.equal(url.searchParams.get("lat"), "30.3365");
    assert.equal(url.searchParams.get("lon"), "76.8666");
    assert.equal(url.searchParams.get("limit"), "1");
    assert(!url.searchParams.has("name"));
    assert(!url.searchParams.has("phone"));
    return new Response(JSON.stringify(payload), { status: 200 });
  }) as typeof fetch);
  const [a, b] = await Promise.all([
    lookup(30.3365, 76.8666),
    lookup(30.3365, 76.8666),
  ]);
  assert.deepEqual(a, b);
  assert.equal((await lookup(30.3365, 76.8666)).city, "Ambala");
  assert.equal(calls, 1);
});
test("provider failure leaves labels empty instead of choosing a neighbouring settlement", async () => {
  const lookup = createReverseAddressLookup((async () => {
    throw new Error("Provider offline");
  }) as typeof fetch);
  const address = await lookup(30.7333, 76.7794);
  assert.equal(address.countryCode, undefined);
  assert.equal(address.city, undefined);
  assert.equal(address.addressLine1, undefined);
});
test("API place names become editable address and landmark defaults while postal city remains separate", () => {
  const address = photonAddress({
    features: [
      {
        properties: {
          type: "house",
          osm_key: "amenity",
          osm_value: "hospital",
          name: "Neighbouring hospital",
          city: "Nanhera",
          county: "Ambala Cantt",
          state: "Haryana",
          countrycode: "IN",
          postcode: "133001",
        },
      },
    ],
  })!;
  assert.equal(address.city, "Nanhera");
  assert.equal(address.county, "Ambala Cantt");
  assert.equal(address.addressLine1, "Neighbouring hospital");
  assert.equal(address.landmark,"Neighbouring hospital");
  assert.equal(address.postalCode, "133001");
  const ordinary = photonAddress({
    features: [
      {
        properties: {
          city: "Sample City",
          county: "Sample District",
          suburb: "Precise neighbourhood",
          district: "Broad district",
        },
      },
    ],
  })!;
  assert.equal(ordinary.city, "Sample City");
  assert.equal(ordinary.addressLine2, "Precise neighbourhood");
});
test("name, house/street and village are retained without duplicate address components",()=>{
  const result=photonAddress({features:[{properties:{name:"Example Centre",street:"Example Road",housenumber:"7",village:"Example Village",postcode:"133001",countrycode:"in"}}]})!;
  assert.equal(result.addressLine1,"Example Centre, 7, Example Road, Example Village");
  assert.equal(result.landmark,"Example Centre");assert.equal(result.village,"Example Village");
  assert.equal(photonAddress({features:[{properties:{name:"Same Road",street:"Same Road"}}]})!.addressLine1,"Same Road");
});
test("postal city/state take priority while county/country and the selected pin remain independent",async()=>{
  const raw={city:"Nanhera",county:"Ambala Cantt",state:"Raw State",country:"India",countryCode:"IN",postalCode:"133001"};
  const lookup={lookup:async()=>({pincode:"133001",city:"Ambala",state:"Haryana",stateCode:"HR",area:null,areas:[]})};
  const resolved=await resolvePostalAddress(raw,lookup);
  assert.equal(resolved.city,"Ambala");assert.equal(resolved.state,"Haryana");assert.equal(resolved.stateCode,"HR");
  assert.equal(resolved.county,"Ambala Cantt");assert.equal(resolved.country,"India");assert.equal(resolved.countryCode,"IN");
  assert(!Object.hasOwn(resolved,"latitude"));
  assert.deepEqual(await resolvePostalAddress(raw,{lookup:async()=>{throw Error("offline");}}),raw);
  assert.equal((await resolvePostalAddress(raw,{lookup:async()=>({...await lookup.lookup(),city:""})})).city,"Nanhera");
  let called=false;await resolvePostalAddress({...raw,countryCode:"US"},{lookup:async()=>{called=true;return lookup.lookup();}});assert.equal(called,false);
});
