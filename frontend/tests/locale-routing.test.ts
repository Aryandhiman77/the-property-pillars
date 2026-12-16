import assert from "node:assert/strict";
import {test} from "node:test";
import {localizePath} from "../src/i18n/config";

test("language switching supports unprefixed English and prefixed secondary languages", () => {
  assert.equal(localizePath("/", "hi"), "/hi");
  assert.equal(localizePath("/hi", "en"), "/");
  assert.equal(localizePath("/hi/materials", "en"), "/materials");
  assert.equal(localizePath("/materials", "hi"), "/hi/materials");
  assert.equal(localizePath("/en/dealers", "pa"), "/pa/dealers");
  assert.equal(localizePath("/en/dealers", "en"), "/dealers");
  assert.equal(localizePath("/enquiries", "hi"), "/hi/enquiries");
});
