import {test} from "node:test";
import assert from "node:assert/strict";
import {discoveryCityNames} from "../src/locations/discovery-names.js";
test("postal city matching includes local catalogue variants without unrelated alias towns",()=>{
  const names=discoveryCityNames("Ambala","IN","Haryana");
  assert(names.includes("Ambala"));assert(names.includes("Ambala Sadar"));assert(!names.includes("Kasauli"));
  assert(discoveryCityNames("Ambala Cantt","IN","Haryana").includes("Ambala Sadar"));
  assert(!discoveryCityNames("Ambala","US","Haryana").includes("Ambala Sadar"));
  assert(!discoveryCityNames("Ambala","IN","Punjab").includes("Ambala Sadar"));
  assert(!discoveryCityNames("New York City","US","New York").includes("New York Mills"));
  assert.deepEqual(discoveryCityNames("Unlisted Example City","US"),["Unlisted Example City"]);
});
