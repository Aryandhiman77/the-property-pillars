import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import request from "supertest";
import sharp from "sharp";
import { prisma } from "../src/database/prisma.js";
import { app } from "../src/app.js";
import { env } from "../src/config/env.js";
import { sessionService } from "../src/services/session.service.js";
import { ensureCatalog, masterSeed } from "../src/profiles/masters.js";
import { directory } from "../src/uploads/project-files.js";

test(
  "five-step project API: retries, conditional pricing, legacy data, ownership, private evidence and moderation",
  { skip: process.env.RUN_PROJECT_WIZARD_CHECK !== "1" },
  async (t) => {
    assert.ok(
      ["127.0.0.1", "localhost"].includes(new URL(env.DATABASE_URL).hostname),
      "This rehearsal is local-only.",
    );
    const tenant = await prisma.tenant.create({
      data: { name: "Temporary five-step project verification" },
    });
    const before = env.PUBLIC_TENANT_ID;
    env.PUBLIC_TENANT_ID = tenant.id;
    const cookies: Record<string, string> = {},
      users: Record<string, string> = {};
    const privateFiles: string[] = [];
    t.after(async () => {
      env.PUBLIC_TENANT_ID = before;
      const where = { project: { tenantId: tenant.id } };
      await prisma.projectUnit.deleteMany({ where });
      await prisma.projectPlan.deleteMany({ where });
      await prisma.projectDocument.deleteMany({ where });
      await prisma.constructionUpdate.deleteMany({ where });
      await prisma.projectMedia.deleteMany({ where });
      await prisma.projectVideo.deleteMany({ where });
      await prisma.projectAmenity.deleteMany({ where });
      await prisma.projectSpecification.deleteMany({ where });
      await prisma.projectNearbyPlace.deleteMany({ where });
      await prisma.projectPaymentMilestone.deleteMany({
        where: { plan: { project: { tenantId: tenant.id } } },
      });
      await prisma.projectPaymentPlan.deleteMany({ where });
      await prisma.projectConfiguration.deleteMany({ where });
      await prisma.projectTower.deleteMany({ where });
      await prisma.projectPhase.deleteMany({ where });
      await prisma.builderProject.deleteMany({
        where: { tenantId: tenant.id },
      });
      await prisma.workspaceEvent.deleteMany({
        where: { tenantId: tenant.id },
      });
      await prisma.workspaceItem.deleteMany({ where: { tenantId: tenant.id } });
      await prisma.domainProfile.deleteMany({
        where: { user: { tenantId: tenant.id } },
      });
      await prisma.productSpecificationDefinition.deleteMany({
        where: { tenantId: tenant.id },
      });
      await prisma.masterItem.updateMany({
        where: { tenantId: tenant.id },
        data: { parentId: null },
      });
      await prisma.masterItem.deleteMany({ where: { tenantId: tenant.id } });
      await prisma.user.deleteMany({ where: { tenantId: tenant.id } });
      await prisma.tenant.delete({ where: { id: tenant.id } });
      await Promise.allSettled(
        privateFiles.map((key) => unlink(resolve(directory, key))),
      );
    });
    for (const [key, role] of [
      ["builder", "BUILDER"],
      ["other", "BUILDER"],
      ["owner", "OWNER"],
      ["admin", "ADMIN"],
    ] as const) {
      const user = await prisma.user.create({
        data: {
          tenantId: tenant.id,
          fullName: key,
          role,
          passwordHash: "test-only-disabled",
        },
      });
      users[key] = user.id;
      const session = await sessionService.issue({
        tenantId: tenant.id,
        userId: user.id,
        role,
        passwordHash: "test-only-disabled",
      });
      cookies[key] = `${env.SESSION_COOKIE_NAME}=${session.token}`;
    }
    await ensureCatalog(tenant.id);
    const country = await prisma.masterItem.findFirstOrThrow({
      where: { tenantId: tenant.id, kind: "COUNTRY", code: "IN" },
    });
    const state = masterSeed(
        tenant.id,
        "STATE",
        "HR_TEST",
        "Haryana",
        country.id,
      ),
      city = masterSeed(tenant.id, "CITY", "AMBALA_TEST", "Ambala", state.id);
    await prisma.masterItem.createMany({
      data: [state, city],
      skipDuplicates: true,
    });
    const masters = await prisma.masterItem.findMany({
      where: { tenantId: tenant.id },
    });
    const pick = (kind: string, code?: string) =>
      masters.find((m) => m.kind === kind && (!code || m.code === code))!;
    const http = request(app),
      base = "/api/v1/builder-projects";
    await http.post(base).send({ name: "Denied" }).expect(401);
    await http
      .post(base)
      .set("Cookie", cookies.owner!)
      .send({ name: "Denied" })
      .expect(403);
    await http
      .post(base)
      .set("Cookie", cookies.builder!)
      .send({ name: "Forged owner", builderUserId: users.other })
      .expect(422);
    const requestId = randomUUID(),
      create = () =>
        http
          .post(base)
          .set("Cookie", cookies.builder!)
          .send({ name: "Wizard verification project", requestId });
    const first = await create().expect(201),
      second = await create().expect(201),
      id = first.body.data.id;
    assert.equal(second.body.data.id, id);
    assert.equal(
      await prisma.builderProject.count({ where: { tenantId: tenant.id } }),
      1,
    );
    await http.get(`${base}/${id}`).set("Cookie", cookies.other!).expect(404);
    let revision = 0;
    async function patch(fields: object, expected = 200) {
      const response = await http
        .patch(`${base}/${id}`)
        .set("Cookie", cookies.builder!)
        .send({ revision, fields });
      assert.equal(
        response.status,
        expected,
        JSON.stringify(response.body.error),
      );
      if (response.body.data?.revision != null)
        revision = response.body.data.revision;
      return response;
    }
    async function child(
      kind: string,
      fields: object,
      existing?: string,
      expected = 200,
    ) {
      const response = await http
        .post(`${base}/${id}/sections/${kind}`)
        .set("Cookie", cookies.builder!)
        .send({ revision, id: existing, fields });
      assert.equal(
        response.status,
        expected,
        JSON.stringify(response.body.error),
      );
      if (response.body.data?.revision != null)
        revision = response.body.data.revision;
      return response.body.data?.result;
    }
    const description =
      "<h2>Original rich text</h2><p><strong>Keep this.</strong></p>";
    await patch({
      category: "Residential",
      projectType: "Apartment development",
      countryId: country.id,
      stateId: state.id,
      cityId: city.id,
      aboutHtml: description,
      shortDescription: "Original summary",
      constructionStatus: "UNDER_CONSTRUCTION",
      possession: "2028-12-01",
      registrationNumber: "HR-TEST-123",
      authority: "Haryana RERA",
      regulatoryApplicable: true,
      priceOnRequest: false,
      currency: "INR",
      startingPrice: 7500000,
      contactMethod: "Project enquiry",
    });
    const phase = await child("phases", {
      name: "Existing phase",
      code: "PHASE-KEEP",
    });
    const tower = await child("towers", {
      name: "Existing tower",
      phaseId: phase.id,
      code: "TOWER-KEEP",
    });
    await child("specifications", {
      name: "Existing specification",
      description: "Preserve technical details",
    });
    const config = {
      name: "2 BHK",
      categoryId: pick("PROPERTY_CATEGORY", "RESIDENTIAL").id,
      typeId: pick("PROPERTY_TYPE", "APARTMENT").id,
      areaUnitId: pick("AREA_UNIT", "SQFT").id,
      carpetArea: 900,
      builtUpArea: 1100,
      bedrooms: 2,
      bathrooms: 2,
      priceMode: "EXACT",
      currency: "INR",
      startingPrice: 7500000,
      sortOrder: 0,
      active: true,
    };
    const residential = await child("configurations", config);
    await child(
      "configurations",
      { ...config, name: "Zero price", startingPrice: 0 },
      undefined,
      422,
    );
    await child(
      "configurations",
      { ...config, priceMode: "RANGE", maximumPrice: 7000000 },
      residential.id,
      422,
    );
    const ranged = await child(
      "configurations",
      { ...config, priceMode: "RANGE", maximumPrice: 8500000 },
      residential.id,
    );
    assert.equal(Number(ranged.maximumPrice), 8500000);
    const requested = await child(
      "configurations",
      { ...config, priceMode: "ON_REQUEST", maximumPrice: 8500000 },
      residential.id,
    );
    assert.equal(requested.startingPrice, null);
    assert.equal(requested.maximumPrice, null);
    assert.equal(requested.currency, null);
    await child("configurations", config, residential.id);
    const commercial = pick("PROPERTY_CATEGORY", "COMMERCIAL"),
      plot = pick("PROPERTY_CATEGORY", "PLOT_LAND");
    await child("configurations", {
      name: "Shop",
      categoryId: commercial.id,
      typeId: masters.find(
        (m) => m.kind === "PROPERTY_TYPE" && m.parentId === commercial.id,
      )!.id,
      areaUnitId: config.areaUnitId,
      builtUpArea: 500,
      fitOut: "Bare shell",
      priceMode: "ON_REQUEST",
    });
    await child("configurations", {
      name: "Residential plot",
      categoryId: plot.id,
      typeId: masters.find(
        (m) => m.kind === "PROPERTY_TYPE" && m.parentId === plot.id,
      )!.id,
      areaUnitId: config.areaUnitId,
      plotArea: 1800,
      priceMode: "RANGE",
      currency: "INR",
      startingPrice: 4000000,
      maximumPrice: 5000000,
    });
    await child("amenities", {
      masterId: pick("AMENITY").id,
      status: "Proposed",
    });
    const units = await http
      .post(`${base}/${id}/units`)
      .set("Cookie", cookies.builder!)
      .send({
        revision,
        units: [
          {
            number: "101",
            code: "KEEP-101",
            configurationId: residential.id,
            phaseId: phase.id,
            towerId: tower.id,
          },
        ],
      })
      .expect(200);
    revision = units.body.data.revision;
    await child(
      "configurations",
      { ...config, active: false },
      residential.id,
      422,
    );
    const profile = await prisma.domainProfile.findUniqueOrThrow({
      where: { userId_role: { userId: users.builder!, role: "BUILDER" } },
    });
    await prisma.builderProfile.update({
      where: { profileId: profile.id },
      data: {
        companyReference: "COMPANY-TEST-123",
        brandName: "Verified test builder",
      },
    });
    const png = await sharp({
      create: { width: 48, height: 48, channels: 3, background: "#164759" },
    })
      .png()
      .toBuffer();
    const upload = await http
      .post("/api/v1/uploads")
      .set("Cookie", cookies.builder!)
      .set("X-Upload-Purpose", "builderProjects:mediaUrls")
      .type("png")
      .send(png)
      .expect(201);
    await child("media", {
      url: upload.body.data.url,
      category: "Cover",
      classification: "Render",
      sortOrder: 0,
    });
    const legacyImage = await prisma.projectMedia.create({
      data: {
        projectId: id,
        url: "https://example.invalid/existing-render.jpg",
        category: "Other",
        classification: "Render",
        sortOrder: 1,
      },
    });
    await child(
      "media",
      {
        url: legacyImage.url,
        category: "Other",
        classification: "Render",
        caption: "Existing image retained",
        sortOrder: 1,
      },
      legacyImage.id,
    );
    await child(
      "media",
      {
        url: legacyImage.url,
        category: "Other",
        classification: "Render",
        sortOrder: 2,
      },
      undefined,
      422,
    );
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF");
    const certificate = await http
      .post(`/api/v1/projects/${id}/assets/documents`)
      .set("Cookie", cookies.builder!)
      .field("revision", String(revision))
      .field(
        "metadata",
        JSON.stringify({
          title: "Private RERA",
          category: "RERA certificate",
          visibility: "PRIVATE",
        }),
      )
      .attach("file", pdf, "certificate.pdf")
      .expect(200);
    revision = certificate.body.data.revision;
    const stored = await prisma.projectDocument.findUniqueOrThrow({
      where: { id: certificate.body.data.result.id },
    });
    privateFiles.push(stored.key);
    await http
      .get(`/api/v1/projects/${id}/assets/${stored.id}/document`)
      .expect(404);
    await http
      .get(`/api/v1/projects/${id}/assets/${stored.id}/document`)
      .set("Cookie", cookies.other!)
      .expect(404);
    await patch({ name: "Renamed safely", step: 20 });
    const restored = (
      await http
        .get(`${base}/${id}`)
        .set("Cookie", cookies.builder!)
        .expect(200)
    ).body.data;
    assert.equal(restored.aboutHtml, description);
    assert.equal(restored.phases[0].code, "PHASE-KEEP");
    assert.equal(restored.towers[0].code, "TOWER-KEEP");
    assert.equal(
      restored.specifications[0].description,
      "Preserve technical details",
    );
    assert.equal(restored.configurations.length, 3);
    assert.equal(
      restored.configurations.find(
        (r: { id: string }) => r.id === residential.id,
      )._count.units,
      1,
    );
    const submissionId = randomUUID(),
      review = (extra: object = {}) =>
        http
          .post(`${base}/${id}/review`)
          .set("Cookie", cookies.builder!)
          .send({
            revision,
            status: "PENDING_REVIEW",
            wizardSubmission: true,
            declaration: true,
            submissionId,
            ...extra,
          });
    await review({ declaration: false }).expect(422);
    await review().expect(422);
    await prisma.domainProfile.update({
      where: { id: profile.id },
      data: { verification: "VERIFIED" },
    });
    const submitted = await review().expect(200),
      replayed = await review().expect(200);
    assert.equal(replayed.body.data.replayed, true);
    assert.equal(replayed.body.data.revision, submitted.body.data.revision);
  await review({ verifyRegistration: true }).expect(403);
    revision = submitted.body.data.revision;
    await http.get(`/api/v1/public/new-projects/${id}`).expect(404);
    await patch({ name: "Cannot edit during review" }, 409);
    await http
      .post(`${base}/${id}/review`)
      .set("Cookie", cookies.builder!)
      .send({ revision, status: "PUBLISHED", verifyRegistration: true })
      .expect(403);
    const approved = await http
      .post(`${base}/${id}/review`)
      .set("Cookie", cookies.admin!)
      .send({ revision, status: "APPROVED", verifyRegistration: true })
      .expect(200);
    revision = approved.body.data.revision;
    const published = await http
      .post(`${base}/${id}/review`)
      .set("Cookie", cookies.admin!)
      .send({ revision, status: "PUBLISHED" })
      .expect(200);
    revision = published.body.data.revision;
    const publicProject = await http
      .get(`/api/v1/public/new-projects/${id}`)
      .expect(200);
    assert.equal(publicProject.body.data.name, "Renamed safely");
    const publicAssets = await http
      .get(`/api/v1/projects/${id}/assets`)
      .expect(200);
    assert.equal(publicAssets.body.data.documents.length, 0);
    assert.equal(
      (await prisma.builderProject.findUniqueOrThrow({ where: { id } }))
        .regulatoryVerified,
      true,
    );
    assert.equal(
      await prisma.workspaceEvent.count({
        where: { itemId: id, action: "PROJECT_PENDING_REVIEW" },
      }),
      1,
    );
  },
);
