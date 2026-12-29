import assert from "node:assert/strict";
import {test} from "node:test";
import {exactPlaceCity, localityChoices} from "../src/features/dashboard/place-options";

const postal = {pincode: "133001", city: "Ambala", state: "Haryana", stateCode: "06", area: "Mahesh Nagar", areas: ["Mahesh Nagar", "Gobind Nagar", "mahesh nagar"]};

test("saved city names resolve accented catalogue names without guessing namesakes or prefixes", () => {
  const city = {id: "1278860", name: "Ambāla"};
  assert.equal(exactPlaceCity([city, {id: "other", name: "Ambala Sadar"}], "Ambala")?.id, city.id);
  assert.equal(exactPlaceCity([city, {id: "namesake", name: "Ambala"}], "Ambala"), undefined);
  assert.equal(exactPlaceCity([{id: "other", name: "Ambala Sadar"}], "Ambala"), undefined);
});

test("locality options merge existing listings and the matching PIN without duplicate areas", () => {
  const existing = [{id: "listing-area", name: "Sector 10"}, {id: "existing", name: "Gobind Nagar"}];
  assert.deepEqual(localityChoices(existing, postal, "IN", "Ambāla", "Haryana", "").map(option => option.name), ["Sector 10", "Gobind Nagar", "Mahesh Nagar"]);
  assert.deepEqual(localityChoices(existing, postal, "IN", "Ambala", "Haryana", "nagar").map(option => option.name), ["Gobind Nagar", "Mahesh Nagar"]);
});

test("changing country, city or region never reuses areas from an incompatible PIN", () => {
  for (const [country, city, state] of [["GB", "Ambala", "Haryana"], ["IN", "Noida", "Uttar Pradesh"], ["IN", "Ambala", "Punjab"], ["IN", "Ambala", ""]]) {
    assert.deepEqual(localityChoices([], postal, country!, city!, state!, ""), []);
  }
  assert.deepEqual(localityChoices([{id: "custom", name: "Existing locality"}], null, "IN", "Ambala", "Haryana", ""), [{id: "custom", name: "Existing locality"}]);
});
