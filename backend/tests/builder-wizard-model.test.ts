import { test } from "node:test";
import assert from "node:assert/strict";
import {basic} from "../src/projects/validation.js";
import {
  basePatch,
  configurationErrors,
  configKeys,
  recordPayload,
  resumeStep,
  suggestedPrice,
  validateStep,
  formatPrice,
} from "../../frontend/src/features/projects/wizard-model.js";

test("typed project localities round-trip through the wizard patch and existing API schema",()=>{
  const old={localityId:"legacy-locality",localityName:"Sector 3"};
  const patch=basePatch(1,{localityId:null,localityName:"New neighbourhood"},old,"",false);
  assert.deepEqual(basic.parse(patch),{localityId:null,localityName:"New neighbourhood"});
  assert.deepEqual(basePatch(1,old,old,"",false),{});
  assert.deepEqual(basic.parse(basePatch(1,{localityId:null,localityName:""},old,"",false)),{localityId:null,localityName:null});
  assert(!basic.safeParse({localityName:"x".repeat(161)}).success);
});

test("wizard partial patches preserve untouched rich descriptions and advanced project data", () => {
  const old = {
    name: "Old project",
    aboutHtml: "<h2>Original</h2><p>Rich <b>description</b></p>",
    shortDescription: "Original summary",
    legalName: "Legal name",
    regulatoryNotes: "Evidence",
    declaredPhases: 4,
  };
  assert.deepEqual(
    basePatch(1, { ...old, name: "New name" }, old, "Normalised text", false),
    { name: "New name" },
  );
  const edited = basePatch(1, old, old, "<p>New description</p>", true);
  assert.equal(edited.aboutHtml, "<p>New description</p>");
  assert.equal(edited.shortDescription, "New description");
  assert.equal("regulatoryNotes" in edited, false);
  assert.equal("declaredPhases" in edited, false);
  assert.deepEqual(
    basePatch(
      1,
      { name: "New draft" },
      { name: "New draft", precision: "LOCALITY_ONLY" },
      "",
      false,
    ),
    {},
  );
});
test("configuration pricing rejects zero, reversed ranges and missing measurements", () => {
  const config = {
    name: "2 BHK",
    categoryId: "residential",
    typeId: "flat",
    areaUnitId: "sqft",
    carpetArea: 900,
    priceMode: "EXACT",
    currency: "INR",
    startingPrice: 7500000,
  };
  assert.deepEqual(configurationErrors(config), {});
  assert.ok(configurationErrors({ ...config, startingPrice: 0 }).startingPrice);
  assert.ok(
    configurationErrors({
      ...config,
      priceMode: "RANGE",
      maximumPrice: 7000000,
    }).maximumPrice,
  );
  assert.ok(configurationErrors({ ...config, carpetArea: null }).area);
  assert.deepEqual(
    configurationErrors({
      ...config,
      priceMode: "ON_REQUEST",
      startingPrice: null,
      currency: null,
    }),
    {},
  );
});
test("configuration payloads clear stale on-request prices and exclude internal/relation keys", () => {
  const payload = recordPayload(
    {
      id: "existing",
      clientId: "local",
      priceMode: "ON_REQUEST",
      startingPrice: 500,
      maximumPrice: 600,
      currency: "INR",
      carpetArea: 900,
      builtUpArea: 1100,
      _areaBasis: "carpetArea",
      _count: { units: 3 },
    },
    configKeys,
  );
  assert.equal(payload.startingPrice, null);
  assert.equal(payload.maximumPrice, null);
  assert.equal(payload.currency, null);
  assert.equal(payload.carpetArea, 900);
  assert.equal(payload.builtUpArea, 1100);
  assert.equal("id" in payload, false);
  assert.equal("_count" in payload, false);
  assert.equal("clientId" in payload, false);
});
test("price suggestions require complete active configurations in one currency", () => {
  const first = { priceMode: "EXACT", currency: "INR", startingPrice: 7500000 };
  assert.deepEqual(
    suggestedPrice([first, { ...first, startingPrice: 6500000 }]),
    { currency: "INR", price: 6500000 },
  );
  assert.equal(suggestedPrice([first, { ...first, currency: "USD" }]), null);
  assert.equal(suggestedPrice([first, { priceMode: "ON_REQUEST" }]), null);
  assert.equal(suggestedPrice([{ ...first, startingPrice: null }]), null);
  assert.equal(suggestedPrice([{ ...first, active: false }]), null);
  assert.equal(suggestedPrice([{ ...first, priceMode: "RANGE", maximumPrice: null }]), null);
  assert.equal(suggestedPrice([{ ...first, priceMode: "RANGE", maximumPrice: 1 }]), null);
  assert.equal(suggestedPrice([{ ...first, priceMode: null }]), null);
  assert.equal(formatPrice(7500000, "INR"), "₹75 Lakh");
  assert.equal(formatPrice(12500000, "INR"), "₹1.25 Cr");
});
test("wizard gates required details, stage-specific dates, active configurations and the cover image", () => {
  assert.ok(validateStep(1, {}, "", [], []).name);
  assert.ok(validateStep(1, {}, "<p></p>", [], []).description);
  const regulatory = {
    registrationNumber: "HR-123",
    authority: "RERA",
    constructionStatus: "COMPLETED",
    possession: "2028-01-01",
  };
  assert.ok(validateStep(2, regulatory, "", [], []).completed);
  assert.deepEqual(
    validateStep(2, { ...regulatory, completed: "2027-01-01" }, "", [], []),
    {},
  );
  assert.ok(
    validateStep(3, { priceOnRequest: true }, "", [], []).configurations,
  );
  assert.deepEqual(
    validateStep(
      4,
      {},
      "",
      [],
      [
        {
          clientId: "cover",
          category: "Cover",
          url: "/image.webp",
          classification: "",
        },
      ],
    ), {},
  );
  assert.deepEqual(
    validateStep(
      4,
      {},
      "",
      [],
      [
        {
          clientId: "cover",
          category: "Cover",
          url: "/image.webp",
          classification: "Render",
        },
      ],
    ),
    {},
  );
});
test("legacy twenty-step positions map to the corresponding five-step form", () => {
  assert.deepEqual(
    [1, 2, 3, 6, 7, 10, 11, 17, 18, 20].map(resumeStep),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
  );
});
