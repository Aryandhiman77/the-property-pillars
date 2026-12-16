// Real local API/browser rehearsal. No production mocks or persistent seed data.
// Run with: TPP_PLAYWRIGHT_CORE=<installed playwright-core path> node --import tsx scripts/verify-builder-wizard.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { prisma } from "../src/database/prisma.ts";
import { env } from "../src/config/env.ts";
import { sessionService } from "../src/services/session.service.ts";
import { ensureCatalog, masterSeed } from "../src/profiles/masters.ts";
import { removeProjectFixture } from "../tests/project-fixture-cleanup.ts";
import { directory } from "../src/uploads/project-files.ts";

assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname),
  "Local database only.",
);
const base = process.env.TEST_SITE || "http://127.0.0.1:3000";
assert.ok(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Local browser target only.",
);
const require = createRequire(import.meta.url);
const engines = require(process.env.TPP_PLAYWRIGHT_CORE || "playwright-core");
const tenant = await prisma.tenant.create({
  data: { name: "Temporary five-step project verification browser" },
});
const privateFiles = [];
let browser, page;
try {
  const user = await prisma.user.create({
    data: {
      tenantId: tenant.id,
      fullName: "Wizard browser builder",
      email: randomUUID() + "@example.invalid",
      emailVerifiedAt: new Date(),
      role: "BUILDER",
      passwordHash: "browser-test-disabled",
    },
  });
  await prisma.domainProfile.create({
    data: {
      userId: user.id,
      role: "BUILDER",
      verification: "VERIFIED",
      builderProfile: {
        create: {
          brandName: "Wizard browser homes",
          companyReference: "COMPANY-BROWSER-123",
        },
      },
    },
  });
  const session = await sessionService.issue({
    userId: user.id,
    tenantId: tenant.id,
    role: "BUILDER",
    passwordHash: "browser-test-disabled",
  });
  await ensureCatalog(tenant.id);
  const country = await prisma.masterItem.findFirstOrThrow({
    where: { tenantId: tenant.id, kind: "COUNTRY", code: "IN" },
  });
  const state = masterSeed(
      tenant.id,
      "STATE",
      "WIZARD_TEST_REGION",
      "Wizard test region",
      country.id,
    ),
    city = masterSeed(
      tenant.id,
      "CITY",
      "WIZARD_TEST_CITY",
      "Wizard test city",
      state.id,
    );
  await prisma.masterItem.createMany({
    data: [state, city],
    skipDuplicates: true,
  });
  const masters = await prisma.masterItem.findMany({
    where: { tenantId: tenant.id },
  });
  const residential = masters.find(
      (m) => m.kind === "PROPERTY_CATEGORY" && m.code === "RESIDENTIAL",
    ),
    apartment = masters.find(
      (m) => m.kind === "PROPERTY_TYPE" && m.code === "APARTMENT",
    ),
    unit = masters.find((m) => m.kind === "AREA_UNIT" && m.code === "SQFT"),
    amenity = masters.find((m) => m.kind === "AMENITY");
  const engineName = process.env.TEST_ENGINE || "chromium",
    width = Number(process.env.TEST_WIDTH || 390);
  browser = await engines[engineName].launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
    isMobile: width < 500,
    hasTouch: width < 500,
  });
  await context.addCookies([
    {
      name: env.SESSION_COOKIE_NAME,
      value: session.token,
      url: base,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await context.addInitScript(() =>
    sessionStorage.setItem(
      "tpp-site-location",
      JSON.stringify({
        status: "ready",
        place: { countryCode: "IN", city: "Ambala", state: "Haryana" },
      }),
    ),
  );
  page = await context.newPage();
  const consoleErrors = [],
    requests = [];
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("response", async (response) => {
    if (
      response.url().includes("/builder-projects") &&
      response.status() >= 400
    )
      console.log(
        JSON.stringify({
          apiError: response.status(),
          body: await response.json().catch(() => null),
        }),
      );
  });
  page.on("request", (request) => {
    if (
      request.url().includes("/builder-projects") &&
      request.method() !== "GET"
    )
      requests.push({ url: request.url(), body: request.postDataJSON() });
  });
  await page.goto(base + "/en/projects/new", {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  await page
    .getByRole("heading", { name: "Post a Builder Project", exact: true })
    .waitFor({ timeout: 90000 });
  const wizard = page.locator("section[aria-busy]");
  const next = () =>
    wizard
      .getByRole("button", { name: "Save and continue", exact: true })
      .click();
  const waitStep = async (step) => {
    await page.waitForFunction(
      (step) =>
        document
          .querySelectorAll('nav[aria-label="Project form steps"] button')
          [step - 1]?.getAttribute("aria-current") === "step",
      step,
      { timeout: 30000 },
    );
  };
  const screenshot = async (step) => {
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
    );
    await page.screenshot({
      path: `../../tmp/builder-wizard-real-${engineName}-${width}-step-${step}.png`,
      fullPage: true,
    });
  };
  async function choose(label, name) {
    await wizard.getByRole("combobox", { name: label, exact: true }).click();
    const search = page.getByRole("searchbox", {
      name: "Search " + label,
      exact: true,
    });
    await search.fill(name);
    const labelPattern = new RegExp(
      "^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?: ·|$)",
    );
    await page
      .getByRole("option", { name: labelPattern })
      .getByRole("button")
      .click({ timeout: 20000 });
  }
  await next();
  await waitStep(1);
  await wizard
    .getByText("Enter or choose the project name.", { exact: true })
    .waitFor();
  assert.equal(
    await prisma.builderProject.count({ where: { tenantId: tenant.id } }),
    0,
  );
  await wizard
    .getByRole("textbox", { name: /^Project name/ })
    .fill("Browser-created Green Heights");
  await wizard
    .getByLabel("Project category", { exact: false })
    .selectOption("Residential");
  await choose("Project type", apartment.name);
  const frame = page.frameLocator(".tox-edit-area iframe");
  await frame
    .locator("body")
    .fill("A complete development entered through the real five-step form.");
  await choose("Country", country.name);
  await choose("State or region", state.name);
  await choose("City", city.name);
  await screenshot(1);
  await next();
  await waitStep(2);
  const created = await prisma.builderProject.findFirstOrThrow({
    where: { tenantId: tenant.id },
  });
  assert.equal(created.countryId, country.id);
  assert.equal(created.cityId, city.id);
  await wizard
    .getByRole("textbox", { name: /^RERA Project Registration number/ })
    .fill("HR-BROWSER-123");
  await wizard
    .getByLabel("Regulatory authority", { exact: false })
    .fill("Haryana RERA");
  await wizard
    .getByLabel("Construction stage", { exact: false })
    .selectOption("UNDER_CONSTRUCTION");
  await wizard
    .getByLabel("Expected possession date", { exact: false })
    .fill("2028-12-01");
  await wizard
    .getByLabel("Upload RERA certificate", { exact: true })
    .setInputFiles({
      name: "rera.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"),
    });
  await screenshot(2);
  await next();
  await waitStep(3);
  const certificate = await prisma.projectDocument.findFirstOrThrow({
    where: { projectId: created.id, category: "RERA certificate" },
  });
  privateFiles.push(certificate.key);
  assert.equal(certificate.visibility, "PRIVATE");
  await wizard
    .getByRole("button", { name: "Add configuration", exact: true })
    .click();
  await wizard
    .getByLabel("Configuration name", { exact: false })
    .fill("2 BHK Type A");
  await choose("Property category", residential.name);
  await choose("Property type", apartment.name);
  await choose("Area unit", unit.name);
  await wizard.getByLabel("Carpet area", { exact: false }).fill("900");
  await wizard.getByLabel("Bedrooms", { exact: false }).fill("2");
  await wizard.getByLabel("Bathrooms", { exact: false }).fill("2");
  await wizard
    .locator('[data-config="0"]')
    .getByRole("spinbutton", { name: /^Price/ })
    .fill("7500000");
  await wizard
    .getByRole("button", { name: "Use suggested price", exact: true })
    .click();
  await screenshot(3);
  await next();
  await waitStep(4);
  const config = await prisma.projectConfiguration.findFirstOrThrow({
    where: { projectId: created.id },
  });
  assert.equal(Number(config.carpetArea), 900);
  assert.equal(Number(config.startingPrice), 7500000);
  const png = await sharp({
    create: { width: 160, height: 90, channels: 3, background: "#bc9252" },
  })
    .png()
    .toBuffer();
  await wizard
    .getByLabel("Project photos", { exact: true })
    .setInputFiles({ name: "project.png", mimeType: "image/png", buffer: png });
  await wizard
    .getByRole("button", { name: "Set as cover", exact: true })
    .click();
  await next();
  await waitStep(4);
  await wizard
    .getByText("Choose the classification for every image.", { exact: true })
    .waitFor();
  await wizard
    .getByLabel("Image classification", { exact: false })
    .selectOption("Render");
  await choose("Add amenities", amenity.name);
  await wizard
    .getByLabel("Amenity status", { exact: false })
    .selectOption("Proposed");
  await wizard.getByRole("button", { name: "Save draft", exact: true }).click();
  await wizard.getByText("Draft saved", { exact: true }).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitStep(4);
  assert.equal(
    await wizard
      .getByLabel("Image classification", { exact: false })
      .inputValue(),
    "Render",
  );
  assert.equal(
    await wizard.getByLabel("Amenity status", { exact: false }).inputValue(),
    "Proposed",
  );
  await screenshot(4);
  await next();
  await waitStep(5);
  assert.equal(
    await wizard.getByText("RERA certificate", { exact: true }).count(),
    0,
  );
  await wizard
    .getByLabel("Enquiry preference", { exact: false })
    .selectOption("Project enquiry");
  await screenshot(5);
  await wizard
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await wizard
    .getByText("Confirm your authority and the accuracy of these details.", {
      exact: true,
    })
    .waitFor();
  await wizard
    .getByLabel("I confirm that these details are accurate", { exact: false })
    .check();
  await wizard
    .getByRole("button", { name: "Submit for review", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Project submitted for review", exact: true })
    .waitFor({ timeout: 30000 });
  const result = await prisma.builderProject.findUniqueOrThrow({
    where: { id: created.id },
  });
  assert.equal(result.moderation, "SUBMITTED");
  assert.equal(result.publication, "UNPUBLISHED");
  assert.equal(result.regulatoryVerified, false);
  assert.equal(
    await prisma.builderProject.count({ where: { tenantId: tenant.id } }),
    1,
  );
  assert.equal(requests.filter((r) => r.url.endsWith("/review")).length, 1);
  assert.deepEqual(consoleErrors, []);
  console.log(
    JSON.stringify({
      engine: engineName,
      width,
      realApi: true,
      allFiveSteps: true,
      requiredValidation: true,
      draftResume: true,
      imageUpload: true,
      privateCertificate: true,
      declaration: true,
      submitted: result.moderation,
      publication: result.publication,
      consoleErrors,
    }),
  );
} catch (error) {
  if (page) {
    console.log(
      await page
        .locator("body")
        .innerText()
        .catch(() => "Browser page unavailable"),
    );
    await page
      .screenshot({
        path: "../../tmp/builder-wizard-real-failure.png",
        fullPage: true,
      })
      .catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  for (const document of await prisma.projectDocument.findMany({
    where: { project: { tenantId: tenant.id } },
    select: { key: true },
  }))
    privateFiles.push(document.key);
  await removeProjectFixture(tenant.id);
  await Promise.allSettled(
    [...new Set(privateFiles)].map((key) => unlink(resolve(directory, key))),
  );
  await prisma.$disconnect();
}
