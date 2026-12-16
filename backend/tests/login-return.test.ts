import assert from "node:assert/strict";
import {test} from "node:test";
import {localeHome, localePrefix, safeLoginReturn, unlocalizedPath} from "@the-property-pillar/contracts";
import {googleRoleSchema} from "../src/schemas/auth.schema.js";

test("sign-in defaults to the localized website home", () => {
  assert.equal(safeLoginReturn(undefined), "/");
  assert.equal(safeLoginReturn(undefined, "hi"), "/hi");
});

test("English paths are unprefixed while other languages retain their prefixes", () => {
  assert.equal(localeHome("en"), "/");
  assert.equal(localePrefix("en"), "");
  assert.equal(localeHome("hi"), "/hi");
  assert.equal(localePrefix("pa"), "/pa");
  assert.equal(localeHome("unknown"), "/");
  assert.equal(unlocalizedPath("/hi/materials/product_42"), "/materials/product_42");
  assert.equal(unlocalizedPath("/materials/product_42"), "/materials/product_42");
  assert.equal(unlocalizedPath("/en"), "/");
  assert.equal(unlocalizedPath("/enquiries"), "/enquiries");
});

test("sign-in retains unprefixed English tasks and normalizes legacy English links", () => {
  assert.equal(safeLoginReturn("/materials/add-product?status=DRAFT#photos"), "/materials/add-product?status=DRAFT#photos");
  assert.equal(safeLoginReturn("/en/dashboard?view=profile"), "/dashboard?view=profile");
  assert.equal(safeLoginReturn("/en?welcome=1"), "/?welcome=1");
  assert.equal(safeLoginReturn("/"), "/");
  assert.equal(safeLoginReturn("/login?next=/materials"), "/");
  assert.equal(safeLoginReturn("/hi/login?next=/hi/materials", "hi"), "/hi");
});

test("sign-in preserves an internal localized task and its selection", () => {
  const next = "/hi/properties/enquire?kind=project&record=project_42#public-task-title";
  assert.equal(safeLoginReturn(next), next);
  assert.equal(safeLoginReturn("/ar/dashboard?view=billing"), "/ar/dashboard?view=billing");
});

test("sign-in rejects external, malformed and looping return addresses", () => {
  for (const next of ["https://example.com", "//example.com/hi", "/\\example.com/en", "/en//tasks",
    "/en/%2fexample.com", "/en/properties/../login", "/api/v1/auth/session", ["/en/dashboard"]]) {
    assert.equal(safeLoginReturn(next, "pa"), "/pa");
  }
});

test("Google onboarding accepts member roles and rejects privileged or unknown fields", () => {
  assert.equal(googleRoleSchema.safeParse({role: "OWNER"}).success, true);
  assert.equal(googleRoleSchema.safeParse({role: "ADMIN"}).success, false);
  assert.equal(googleRoleSchema.safeParse({role: "OWNER", email: "owner@example.invalid"}).success, false);
});
