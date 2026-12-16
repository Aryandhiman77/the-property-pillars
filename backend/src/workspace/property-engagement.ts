import {createHmac} from "node:crypto";
import {Router, type Request, type Router as ExpressRouter} from "express";
import rateLimit, {ipKeyGenerator} from "express-rate-limit";
import {z} from "zod";
import {normalizeContactPhone, siteLocales} from "@the-property-pillar/contracts";
import {env} from "../config/env.js";
import {sendSuccess} from "../helpers/api-response.js";
import {parseInput} from "../helpers/parse-input.js";
import {requireSession} from "../middleware/session.middleware.js";
import {ApiError} from "../utils/api-error.js";
import {asyncHandler} from "../utils/async-handler.js";
import {contactPhone, reportReasonSchema} from "./config.js";
import {workspacePrisma} from "./db.js";
import {enquiryAccess, readLeadIdentity} from "../services/lead-identity.js";
import {sharedBusinessContact, listingContactChannels} from "./listing-profile.js";
import {propertyVisitorHash} from "./property-views.js";
import {moderatePublicContent} from "./listing-moderation.js";
import {materialContactAfterEnquiry} from "./material-contact.js";

export const propertyEngagementRouter: ExpressRouter = Router();

const idSchema = z.string().regex(/^[a-z0-9_-]{1,80}$/i);
export function limitPropertyWrites() {
  return rateLimit({windowMs: 600_000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false,
    keyGenerator: (req) => req.session ? "account:" + req.session.userId : ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? ""),
    handler: (_req, res) => res.status(429).json({error: {code: "TOO_MANY_REQUESTS", message: "Please wait before sending another submission."}})});
}
const person = {
  fullName: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: contactPhone.refine((phone) => /^\+[1-9]\d{6,14}$/.test(phone), "Include the international country code."),
  requestId: z.string().uuid(),
};
const commentInput = z.object({...person, body: z.string().trim().min(3, "Enter a comment.").max(1200)}).strict();
const enquiryInput = z.object({...person,profileContact: z.literal(true).optional(), email: z.string().email().max(254).optional(), locale: z.enum(siteLocales).default("en"),visitAt:z.string().datetime().refine(v=>Date.parse(v)>Date.now(),"Choose a future visit time.").optional(),message:z.string().trim().max(1000).optional()}).strict();
const pageInput = z.object({page: z.coerce.number().int().min(1).max(1000).default(1)});
const publicComment = {id: true, fullName: true, body: true, createdAt: true} as const;
const reportInput = z.object({reason: reportReasonSchema, requestId: z.string().uuid().optional(), details: z.string().trim().max(2000).default("")}).strict().refine(input => input.reason !== "OTHER" || input.details.length >= 3, {path:["details"], message:"Please describe the issue."});

const tenantFor = (req: Request) => req.session?.tenantId ?? env.PUBLIC_TENANT_ID;
const publicProperty = (id: string, tenantId: string) => ({id, tenantId, collection: "PROPERTIES" as const, status: "PUBLISHED", publicAt: {not: null}});
const replayKey = (req: Request, propertyId: string, requestId: string, purpose: string) =>
  createHmac("sha256", env.JWT_SECRET).update(JSON.stringify([purpose, propertyId, req.session?.userId ?? null, requestId])).digest("hex");

propertyEngagementRouter.post("/public/properties/:id/views", asyncHandler(async (req, res) => {
  const propertyId = parseInput(idSchema, req.params.id);
  const tenantId = tenantFor(req);
  const visitorHash = propertyVisitorHash(tenantId, propertyId, req.ip ?? req.socket.remoteAddress);
  const viewCount = await workspacePrisma.$transaction(async (tx) => {
    const [property] = await tx.$queryRaw<{id: string}[]>`
      SELECT id FROM "WorkspaceItem" WHERE id = ${propertyId} AND "tenantId" = ${tenantId}
        AND collection = 'PROPERTIES' AND status = 'PUBLISHED' AND "publicAt" IS NOT NULL FOR SHARE
    `;
    if (!property) throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
    if (visitorHash) await tx.propertyView.createMany({data: {propertyId, visitorHash}, skipDuplicates: true});
    return tx.propertyView.count({where: {propertyId}});
  });
  sendSuccess(res, {viewCount});
}));

propertyEngagementRouter.get("/public/properties/:id/comments", asyncHandler(async (req, res) => {
  const propertyId = parseInput(idSchema, req.params.id);
  const {page} = parseInput(pageInput, req.query);
  const tenantId = tenantFor(req);
  if (!await workspacePrisma.workspaceItem.findFirst({where: publicProperty(propertyId, tenantId), select: {id: true}})) {
    throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
  }
  const rows = await workspacePrisma.propertyComment.findMany({
    where: {tenantId, propertyId, hidden: false, property: publicProperty(propertyId, tenantId)}, select: publicComment,
    orderBy: [{createdAt: "desc"}, {id: "desc"}], skip: (page - 1) * 10, take: 11,
  });
  sendSuccess(res, {items: rows.slice(0, 10), hasMore: rows.length > 10});
}));

propertyEngagementRouter.post("/public/properties/:id/comments", limitPropertyWrites(), asyncHandler(async (req, res) => {
  const propertyId = parseInput(idSchema, req.params.id);
  const {body, phone, fullName, requestId} = parseInput(commentInput, req.body);
  const tenantId = tenantFor(req);
  const requestKey = replayKey(req, propertyId, requestId, "comment");
  const property = await workspacePrisma.workspaceItem.findFirst({where: publicProperty(propertyId, tenantId), select: {id: true}});
  if (!property) throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
  const existing = await workspacePrisma.propertyComment.findUnique({where: {tenantId_requestKey: {tenantId, requestKey}}, select: {...publicComment, hidden: true}});
  if (existing) {
    const {hidden, ...visible} = existing;
    if (hidden) throw new ApiError(409, "COMMENT_HIDDEN", "This comment has been hidden.");
    sendSuccess(res, visible, 201);
    return;
  }
  await moderatePublicContent("visitor question, feedback or comment on a real estate listing", {body, fullName});
  const comment = await workspacePrisma.$transaction(async (tx) => {
    const [property] = await tx.$queryRaw<{id: string}[]>`
      SELECT id FROM "WorkspaceItem" WHERE id = ${propertyId} AND "tenantId" = ${tenantId}
        AND collection = 'PROPERTIES' AND status = 'PUBLISHED' AND "publicAt" IS NOT NULL FOR SHARE
    `;
    if (!property) throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
    return tx.propertyComment.upsert({
      where: {tenantId_requestKey: {tenantId, requestKey}}, update: {},
      create: {tenantId, propertyId, requestKey, authorId: req.session?.userId, fullName, phone, body},
      select: {...publicComment, hidden: true},
    });
  });
  const {hidden, ...visible} = comment;
  if (hidden) throw new ApiError(409, "COMMENT_HIDDEN", "This comment has been hidden.");
  sendSuccess(res, visible, 201);
}));

propertyEngagementRouter.post("/public/properties/:id/enquiries", enquiryAccess(req => "property:" + req.params.id), limitPropertyWrites(), asyncHandler(async (req, res) => {
  const propertyId = parseInput(idSchema, req.params.id);
  const {phone: submittedPhone, email, fullName, requestId, locale,visitAt,message,profileContact} = parseInput(enquiryInput, req.body);
  if (req.session!.role === "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Administrators cannot send enquiries.");
  const identity = await readLeadIdentity(req, "property:" + propertyId);
  const phone = identity?.phone ?? submittedPhone;
  const visitorType = identity?.visitorType ?? req.session!.role;
  const tenantId = tenantFor(req);
  const enquiryRequestKey = replayKey(req, propertyId, requestId, "enquiry");
  const result = await workspacePrisma.$transaction(async (tx) => {
    const [property] = await tx.$queryRaw<{ownerId: string; title: string; data: {shareContactWithEnquirers?: boolean; contactPhone?: string; sourceListing?: {relatedBusinessContacts?:unknown}}}[]>`
      SELECT "ownerId", title, data FROM "WorkspaceItem" WHERE id = ${propertyId} AND "tenantId" = ${tenantId}
        AND collection = 'PROPERTIES' AND status = 'PUBLISHED' AND "publicAt" IS NOT NULL FOR SHARE
    `;
    if (!property) throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
    if(visitAt && !(await tx.property.count({where:{id:propertyId,availability:{in:["AVAILABLE","RESERVED"]}}})))throw new ApiError(409,"VISIT_UNAVAILABLE","This property is no longer accepting visit requests.");
    if (req.session?.userId === property.ownerId) throw new ApiError(422, "OWN_PROPERTY", "You cannot send an enquiry about your own property.");
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${enquiryRequestKey}, 0))`;
    const existing = await tx.workspaceItem.findUnique({where: {tenantId_enquiryRequestKey: {tenantId, enquiryRequestKey}}, select: {id: true, status: true}});
    const item = existing ?? await tx.workspaceItem.create({
      data: {tenantId, enquiryRequestKey, collection: "PROPERTY_INQUIRIES", parentId: propertyId, targetUserId: property.ownerId,
        ownerId: req.session?.userId, title: property.title, status: "PENDING",
        data: {propertyId, fullName, phone, ...(email ? {email} : {}), visitorType, isDealer: visitorType === "DEALER",
          inquiryType:visitAt?"SITE_VISIT":"CALLBACK",...(visitAt?{preferredVisitAt:visitAt}:{}),...(message?{message}:{}), consentAccepted: true, consentAcceptedAt: new Date().toISOString()},
        events: {create: {tenantId, actorId: req.session?.userId, action: "CREATED", toStatus: "PENDING"}},
        enquiryEmail: {create: {locale, nextAttempt: new Date()}}},
      select: {id: true, status: true},
    });
    const contact = !["SPAM", "ARCHIVED"].includes(item.status) && property.data.shareContactWithEnquirers === true && property.data.contactPhone
      ? normalizeContactPhone(property.data.contactPhone) : undefined;
    if ((profileContact || property.data.shareContactWithEnquirers !== false) && !["SPAM","ARCHIVED"].includes(item.status)) {
      const active = await tx.user.findFirst({where:{id:property.ownerId,tenantId,status:"ACTIVE"},select:{id:true}});
      if (active) {
        const channels = listingContactChannels(active.id,property.data,property.data.sourceListing?.relatedBusinessContacts,true);
        const business = await sharedBusinessContact(tenantId,active.id,tx);
        return {id:item.id,phone:channels.phone || business.phone,whatsapp:channels.whatsapp || business.whatsapp};
      }
    }
    return {id: item.id, ...(contact ? {phone: contact} : {})};
  });
  res.set("Cache-Control", "private, no-store");
  sendSuccess(res, result, 201);
}));

propertyEngagementRouter.post(["/public/professionals/:id/photo-enquiries", "/public/materials/:id/photo-enquiries"],
  enquiryAccess(req => "photos:" + req.params.id), limitPropertyWrites(), asyncHandler(async (req, res) => {
    const id = parseInput(idSchema, req.params.id);
    const {requestId, fullName, email, phone, locale} = parseInput(enquiryInput, req.body);
    const session = req.session!;
    if (session.role === "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Administrators cannot send enquiries.");
    const identity = await readLeadIdentity(req, "photos:" + id);
    const professional = req.path.startsWith("/public/professionals/");
    const tenantId = tenantFor(req);
    const key = replayKey(req, id, requestId, "photos");
    const result = await workspacePrisma.$transaction(async tx => {
      const target = await tx.workspaceItem.findFirst({where: {id, tenantId, publicAt: {not: null},
        collection: professional ? "SERVICE_PROFILES" : "MATERIAL_PRODUCTS",
        status: {in: professional ? ["PUBLISHED"] : ["PUBLISHED", "OUT_OF_STOCK"]}}, select: {ownerId: true, data: true, title: true}});
      if (!target?.ownerId) throw new ApiError(404, "UNAVAILABLE", "This listing is unavailable.");
      if (target.ownerId === session.userId) throw new ApiError(422, "OWN_LISTING", "This is your own listing.");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
      const existing = await tx.workspaceItem.findUnique({where: {tenantId_enquiryRequestKey: {tenantId, enquiryRequestKey: key}}});
      const lead = existing ?? await tx.workspaceItem.create({data: {tenantId, enquiryRequestKey: key, collection: "SERVICE_INQUIRIES",
        title: target.title, status: "PENDING", parentId: id, ownerId: session.userId, targetUserId: target.ownerId,
        data: {...(professional ? {serviceProfileId: id} : {materialProductId: id}), fullName, phone: identity?.phone ?? phone,
          visitorType: identity?.visitorType ?? session.role, ...(email ? {email} : {}), message: professional ? "Please share portfolio photos." : "Please share product photos.",
          consentAccepted: true, consentAcceptedAt: new Date().toISOString()},
        events: {create: {tenantId, actorId: session.userId, action: "CREATED", toStatus: "PENDING"}},
        enquiryEmail: {create: {locale, nextAttempt: new Date()}}}});
      const data = target.data as {publicContactConsent?: boolean; phone?: string; photoEnquiryPhone?: string};
      const shared = professional ? (data.publicContactConsent === true ? data.phone : undefined) : data.photoEnquiryPhone;
      const contact = professional ? shared && lead.status !== "SPAM" ? normalizeContactPhone(shared) : undefined
        : await materialContactAfterEnquiry(tenantId, id, session.userId, tx);
      return {id: lead.id, ...(contact ? {phone: contact} : {})};
    });
    res.set("Cache-Control", "private, no-store");
    sendSuccess(res, result, 201);
  }));

propertyEngagementRouter.post("/public/properties/:id/reports", limitPropertyWrites(), asyncHandler(async (req, res) => {
  const propertyId = parseInput(idSchema, req.params.id);
  const {reason, details, requestId} = parseInput(reportInput, req.body);
  const tenantId = tenantFor(req);
  const userId = req.session?.userId;
  if (req.session?.role === "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Administrators can review listing reports.");
  if (!userId && !requestId) throw new ApiError(422, "REQUEST_ID_REQUIRED", "A submission ID is required.");
  const result = await workspacePrisma.$transaction(async (tx) => {
    const property = await tx.workspaceItem.findFirst({where: publicProperty(propertyId, tenantId), select: {id: true, title: true}});
    if (!property) throw new ApiError(404, "PROPERTY_UNAVAILABLE", "This property is no longer available.");
    const key = replayKey(req, propertyId, userId ?? requestId!, "listing-report");
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const existing = await tx.workspaceItem.findUnique({where: {tenantId_enquiryRequestKey: {tenantId, enquiryRequestKey: key}}, select: {id: true, status: true}});
    if (existing) return {report: existing, exists: true};
    const report = await tx.workspaceItem.create({data: {
      tenantId, ownerId: userId, parentId: propertyId, enquiryRequestKey: key, collection: "GRIEVANCES",
      title: `Property report · ${property.title}`.slice(0, 160), status: "OPEN",
      data: {category: "LISTING", relatedItemId: propertyId, reportReason: reason, details},
      events: {create: {tenantId, actorId: userId, action: "CREATED", toStatus: "OPEN"}},
    }, select: {id: true, status: true}});
    return {report, exists: false};
  });
  sendSuccess(res, result, result.exists ? 200 : 201);
}));

propertyEngagementRouter.use("/workspace/property-comments", requireSession);
propertyEngagementRouter.get("/public/materials/:id/contact", requireSession, asyncHandler(async (req, res) => {
  const id = parseInput(idSchema, req.params.id);
  const phone = await materialContactAfterEnquiry(req.session!.tenantId, id, req.session!.userId);
  if (!phone) throw new ApiError(404, "CONTACT_UNAVAILABLE", "Send an enquiry to access the vendor contact number.");
  res.set("Cache-Control", "private, no-store");
  sendSuccess(res, {phone});
}));
propertyEngagementRouter.get("/workspace/property-comments", asyncHandler(async (req, res) => {
  const {role, tenantId} = req.session!;
  if (role !== "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Only administrators can review comments.");
  const {page} = parseInput(pageInput, req.query);
  const rows = await workspacePrisma.propertyComment.findMany({where: {tenantId},
    select: {...publicComment, hidden: true, property: {select: {id: true, title: true}}},
    orderBy: [{createdAt: "desc"}, {id: "desc"}], skip: (page - 1) * 25, take: 26});
  sendSuccess(res, {items: rows.slice(0, 25), hasMore: rows.length > 25});
}));

propertyEngagementRouter.patch("/workspace/property-comments/:id", asyncHandler(async (req, res) => {
  const {role, tenantId} = req.session!;
  if (role !== "ADMIN") throw new ApiError(403, "ROLE_FORBIDDEN", "Only administrators can review comments.");
  const id = parseInput(idSchema, req.params.id);
  const {hidden} = parseInput(z.object({hidden: z.boolean()}).strict(), req.body);
  if (!hidden) {
    const comment = await workspacePrisma.propertyComment.findFirst({where: {id, tenantId}, select: {body: true, fullName: true}});
    if (comment) await moderatePublicContent("visitor comment on a real estate listing", comment);
  }
  const updated = await workspacePrisma.propertyComment.updateMany({where: {id, tenantId}, data: {hidden}});
  if (!updated.count) throw new ApiError(404, "COMMENT_UNAVAILABLE", "This comment is no longer available.");
  sendSuccess(res, {hidden});
}));
