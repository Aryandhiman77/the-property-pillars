import assert from "node:assert/strict";
import test from "node:test";
import {roleSections} from "@the-property-pillar/contracts";
import {fieldSchema} from "../src/profiles/profile.js";

const website = fieldSchema(roleSections.BUILDER.find(section => section.title === "Company")!.fields.find(field => field.key === "website")!);

test("profile website links accept pasted domains and trim whitespace", () => {
  for (const [input, expected] of [
    ["www.example.com", "https://www.example.com"],
    ["example.co.in/about?from=profile", "https://example.co.in/about?from=profile"],
    ["  https://example.com  ", "https://example.com"],
    ["//example.com/contact", "https://example.com/contact"],
  ]) assert.equal(website.parse(input), expected);
});

test("invalid or unsafe profile links still fail with a field-specific explanation", () => {
  for (const value of ["not a website", "https://", "javascript:alert(1)", "data:text/html,hello", "ftp://example.com"]) {
    const result = website.safeParse(value);
    assert.equal(result.success, false, value);
    if (!result.success) assert.notEqual(result.error.issues[0]?.message, "Invalid url");
  }
});
