import assert from "node:assert/strict";
import { test } from "node:test";
import {
  roleSections,
  profileFieldRequired,
} from "@the-property-pillar/contracts";
import { completion } from "../src/profiles/profile.js";
import {
  professionalCardData,
  professionalDistanceKm,
} from "../src/profiles/professional-cards.js";

test("professional cards require editable identity, practice, expertise and location fields", () => {
  const fields = roleSections.PROFESSIONAL.flatMap((section) => section.fields);
  for (const key of [
    "practiceName",
    "category",
    "designation",
    "about",
    "yearsExperience",
    "localityText",
    "citiesServed",
  ])
    assert.equal(
      fields.find((field) => field.key === key)?.required,
      true,
      key,
    );
  const serviceFocus = fields.find((field) => field.key === "serviceFocus")!;
  assert.ok(serviceFocus);
  assert.equal(profileFieldRequired(serviceFocus, {}), false, "Historical specialisation text stays optional alongside controlled service selection");
  const rera = fields.find((field) => field.key === "reraNumber")!;
  assert.equal(profileFieldRequired(rera, { reraRegistered: false }), false);
  assert.equal(profileFieldRequired(rera, { reraRegistered: true }), true);
  const user = {
    fullName: "Example professional",
    phone: "+12025550100",
    email: "example@example.invalid",
  };
  assert(
    completion("PROFESSIONAL", {}, user)
      .sections.find((section) => section.key === "Account")
      ?.missing.includes("Account photo"),
  );
  assert(
    !completion(
      "PROFESSIONAL",
      {},
      { ...user, profileLogoUrl: "/images/account-avatar-placeholder.svg" },
    )
      .sections.find((section) => section.key === "Account")
      ?.missing.includes("Account photo"),
  );
});

test("professional distance uses both actual points, rounds to tenths and preserves unknown origin", () => {
  assert.equal(
    professionalDistanceKm(undefined, { latitude: 30, longitude: 76 }),
    undefined,
  );
  assert.equal(
    professionalDistanceKm(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 0 },
    ),
    0,
  );
  assert.equal(
    professionalDistanceKm(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 },
    ),
    111.2,
  );
  assert.equal(
    professionalDistanceKm(
      { latitude: NaN, longitude: 0 },
      { latitude: 0, longitude: 1 },
    ),
    undefined,
  );
});

test("professional public cards read profile values without exposing the phone or map coordinates", () => {
  const profile = {
    verification: "VERIFIED",
    user: {
      fullName: "Test professional",
      profileLogoUrl: "/test-portrait.jpg",
      phone: "+12025550100",
    },
    professionalProfile: {
      practiceName: "Example practice",
      designation: "Senior consultant",
      serviceFocus: "Residential & Commercial",
      about: "Saved professional biography",
      yearsExperience: 12,
      reraRegistered: true,
      reraNumber: "EXAMPLE-RERA-123",
      latitude: 30,
      longitude: 76,
      localityText: "Sector 7",
    },
    choices: [
      {
        field: "category",
        master: {
          id: "category",
          code: "CONSULTANT",
          name: "Property Consultant",
        },
      },
    ],
  };
  const values = professionalCardData(profile, {
    latitude: 30.01,
    longitude: 76,
  });
  assert.equal(values.personName, "Test professional");
  assert.equal(values.practiceName, "Example practice");
  assert.equal(values.serviceType, "Property Consultant");
  assert.equal(values.reraNumber, "EXAMPLE-RERA-123");
  assert.equal(values.approximateDistanceKm, 1.1);
  assert.equal(values.contactPhoneMasked, "+XXXXXXXX100");
  assert(!JSON.stringify(values).includes("+12025550100"));
  assert(!Object.hasOwn(values, "latitude"));
  assert(!Object.hasOwn(values, "longitude"));
  const unverified = professionalCardData({
    ...profile,
    verification: "NOT_SUBMITTED",
  });
  assert.equal(unverified.verified, false);
  assert.equal(unverified.hasPhone, true);
  assert.equal(unverified.contactPhoneMasked, "+XXXXXXXX100");
  assert(!JSON.stringify(unverified).includes("+12025550100"));
  assert(!Object.hasOwn(unverified, "latitude"));
  assert(!Object.hasOwn(unverified, "longitude"));
  assert.equal(
    professionalCardData({
      ...profile,
      professionalProfile: {
        ...profile.professionalProfile,
        reraRegistered: false,
      },
    }).reraNumber,
    null,
  );
});
