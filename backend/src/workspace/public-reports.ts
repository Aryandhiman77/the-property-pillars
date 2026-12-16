import {createHmac} from "node:crypto";
import {Router, type Router as ExpressRouter} from "express";
import {z} from "zod";
import type {WorkspaceCollection} from "@prisma/client";
import {env} from "../config/env.js";
import {sendSuccess} from "../helpers/api-response.js";
import {parseInput} from "../helpers/parse-input.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {collectionConfigs, reportReasonSchema} from "./config.js";
import {workspacePrisma as db} from "./db.js";
import {listingProfile} from "./listing-profile.js";
import {serviceAdvertiserProfile} from "./service-advertiser-profile.js";
import {limitPropertyWrites} from "./property-engagement.js";

export const publicReportInput = z.object({
  target: z.enum(["site", "advertisers", "jobs", "materials", "professionals", "workers"]),
  id: z.string().regex(/^[a-z0-9_-]{1,80}$/i).optional(),
  reason: reportReasonSchema,
  details: z.string().trim().max(2000).default(""),
  requestId: z.string().uuid(),
}).strict().superRefine((value, context) => {
  if (value.target !== "site" && !value.id) context.addIssue({code: "custom", path: ["id"], message: "Choose the listing or advertiser to report."});
  if (value.target === "site" && value.id) context.addIssue({code: "custom", path: ["id"], message: "A website report does not need a listing reference."});
  if (value.reason === "OTHER" && value.details.length < 3) context.addIssue({code: "custom", path: ["details"], message: "Please describe the issue."});
});

export const publicReportsRouter: ExpressRouter = Router();
publicReportsRouter.post("/public/reports", limitPropertyWrites(), asyncHandler(async (req, res) => {
  const input = parseInput(publicReportInput, req.body);
  const tenantId = req.session?.tenantId ?? env.PUBLIC_TENANT_ID;
  const userId = req.session?.userId;
  if (req.session?.role === "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Administrators can review reports in the dashboard.");
  if (!await db.tenant.findUnique({where: {id: tenantId}, select: {id: true}})) throw new ApiError(404, "REPORT_UNAVAILABLE", "Reporting is currently unavailable.");
  let title = "Website";
  let parentId: string | undefined;
  if (input.target === "advertisers") {
    // Apply the same visibility rules as the public advertiser page.
    const profile = await serviceAdvertiserProfile(tenantId, input.id!) ?? await listingProfile(tenantId, input.id!);
    if (!profile) throw new ApiError(404, "REPORT_UNAVAILABLE", "This advertiser is no longer available.");
    title = profile.name;
  } else if (input.target !== "site") {
    const config = {jobs: collectionConfigs.jobs, materials: collectionConfigs.materialProducts,
      professionals: collectionConfigs.serviceProfiles, workers: collectionConfigs.workerProfiles}[input.target];
    const item = await db.workspaceItem.findFirst({where: {id: input.id, tenantId, collection: config.dbCollection as WorkspaceCollection,
      status: {in: [...config.publicStatuses!]}, publicAt: {not: null}}, select: {id: true, title: true}});
    if (!item) throw new ApiError(404, "REPORT_UNAVAILABLE", "This listing is no longer available.");
    title = item.title; parentId = item.id;
  }
  const key = createHmac("sha256", env.JWT_SECRET).update(JSON.stringify([
    "public-report", tenantId, input.target, input.id ?? null, userId ?? null, input.requestId,
  ])).digest("hex");
  const result = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))::text`;
    const existing = await tx.workspaceItem.findUnique({where: {tenantId_enquiryRequestKey: {tenantId, enquiryRequestKey: key}}, select: {id: true, status: true}});
    if (existing) return {report: existing, exists: true};
    const report = await tx.workspaceItem.create({data: {
      tenantId, ownerId: userId, parentId, collection: "GRIEVANCES", status: "OPEN", enquiryRequestKey: key,
      title: `${input.target === "advertisers" ? "Advertiser" : input.target === "site" ? "Website" : "Listing"} report · ${title}`.slice(0,160),
      data: {category: "LISTING", reportReason: input.reason, details: input.details,
        ...(input.id ? {relatedItemId: input.id} : {})},
      events: {create: {tenantId, actorId: userId, action: "CREATED", toStatus: "OPEN"}},
    }, select: {id: true, status: true}});
    return {report, exists: false};
  });
  res.set("Cache-Control", "private, no-store");
  sendSuccess(res, result, result.exists ? 200 : 201);
}));
