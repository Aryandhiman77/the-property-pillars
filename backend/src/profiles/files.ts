import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { Router, raw, type Router as ExpressRouter } from "express";
import rateLimit from "express-rate-limit";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { z } from "zod";
import { MAX_RESUME_BYTES, roleSections } from "@the-property-pillar/contracts";
import { uploadDirectory } from "../uploads/images.js";
import { resumeExtension } from "../uploads/resumes.js";
import { prisma } from "../database/prisma.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/api-error.js";
import { asyncHandler } from "../utils/async-handler.js";
import { parseInput } from "../helpers/parse-input.js";
import { sendSuccess } from "../helpers/api-response.js";
import { requireSession } from "../middleware/session.middleware.js";
import {syncWorkerListing, workerPublicPortfolio} from "./worker-listing.js";
import {saveDetail} from "./details.js";
import {logger} from "../utils/logger.js";
import {
  bump,
  conflict,
  editState,
  ensureProfile,
  fileInfo,
  roleOf,
  snapshot,
} from "./profile.js";

const root = resolve(
  uploadDirectory,
  "..",
  basename(resolve(uploadDirectory)) + "-profile-private",
);
const invalidFile = () =>
  new ApiError(
    415,
    "INVALID_FILE",
    "Choose a file whose contents and extension match the requested document type.",
  );
export const profileFiles: ExpressRouter = Router();
profileFiles.post(
  "/",
  requireSession,
  rateLimit({ windowMs: 60000, limit: 20 }),
  raw({
    type: "application/octet-stream",
    limit: Math.max(MAX_RESUME_BYTES, env.MEDIA_IMAGE_MAX_MB * 1048576),
    inflate: false,
  }),
  asyncHandler(async (req, res) => {
    const { field, name, revision } = parseInput(
      z
        .object({
          field: z.string().max(80),
          name: z
            .string()
            .min(1)
            .max(180)
            .regex(/^[^\\/\x00-\x1f]+$/),
          revision: z.coerce.number().int().nonnegative(),
        })
        .strict(),
      req.query,
    );
    const session = req.session!,
      role = roleOf(session.role);
    const [sectionKey, subKey] = field.split(".");
    const top = roleSections[role]
      .flatMap((s) => s.fields)
      .find((f) => f.key === sectionKey);
    const f = subKey ? top?.fields?.find((f) => f.key === subKey) : top;
    if (f?.kind !== "file" || field.split(".").length > 2)
      throw new ApiError(
        403,
        "FILE_PURPOSE",
        "This file field is unavailable for this role.",
      );
    const p = await ensureProfile(session);
    if (p.revision !== revision) throw conflict();
    let bytes: Buffer = req.body;
    if (!Buffer.isBuffer(bytes) || !bytes.length) throw invalidFile();
    const ext = extname(name)
      .slice(1)
      .toLowerCase()
      .replace(/^jpeg$/, "jpg");
    const isPublic = f.use === "IMAGE" || f.use === "PORTFOLIO";
    const detected = await fileTypeFromBuffer(bytes).catch(() => undefined);
    let mime = detected?.mime;
    if (f.use === "RESUME") {
      if (
        bytes.length > MAX_RESUME_BYTES ||
        !ext ||
        (await resumeExtension(bytes)) !== ext
      )
        throw invalidFile();
      mime =
        ext === "doc"
          ? "application/msword"
          : ext === "docx"
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "application/pdf";
    } else if (ext === "pdf" && !isPublic && detected?.ext === "pdf") {
      if (
        bytes.length > MAX_RESUME_BYTES ||
        !bytes.subarray(-2048).includes(Buffer.from("%%EOF"))
      )
        throw invalidFile();
    } else {
      if (
        !["jpg", "png", "webp"].includes(ext) ||
        detected?.ext !== ext ||
        bytes.length > env.MEDIA_IMAGE_MAX_MB * 1048576
      )
        throw invalidFile();
      try {
        const image = sharp(bytes, {
          limitInputPixels: 50_000_000,
          failOn: "error",
        }).rotate();
        bytes = isPublic
          ? await image
              .resize({
                width: 1800,
                height: 1800,
                fit: "inside",
                withoutEnlargement: true,
              })
              .webp()
              .toBuffer()
          : await image.toBuffer();
      } catch {
        throw invalidFile();
      }
      if (isPublic) mime = "image/webp";
    }
    const storageKey = randomUUID();
    await mkdir(root, { recursive: true, mode: 0o700 });
    await writeFile(resolve(root, storageKey), bytes, {
      flag: "wx",
      mode: 0o600,
    });
    try {
      const entry = await prisma.$transaction(async (tx) => {
        await bump(
          tx,
          p,
          session.userId,
          editState(p.verification),
          "Profile file saved",
        );
        const saved=await tx.profileFile.create({
          data: {
            profileId: p.id,
            field,
            category: f.use!,
            visibility: isPublic ? "PUBLIC" : "PROTECTED",
            originalName: name,
            storageKey,
            size: bytes.length,
            mime: mime!,
          },
          select: fileInfo,
        });
        if(role==='BLUE_COLLAR_WORKER'&&field==='portfolio')await tx.workspaceItem.updateMany({where:{tenantId:session.tenantId,ownerId:session.userId,collection:'WORKER_PROFILES',status:{in:['AVAILABLE','BUSY']}},data:{status:'DRAFT',publicAt:null}});
        return saved;
      });
      sendSuccess(res, entry, 201);
    } catch (error) {
      await unlink(resolve(root, storageKey));
      throw error;
    }
  }),
);
profileFiles.delete("/:id", requireSession, asyncHandler(async (req, res) => {
  const session = req.session!;
  const role = roleOf(session.role);
  const {revision, scope} = parseInput(z.object({
    revision: z.coerce.number().int().nonnegative(),
    scope: z.enum(["file", "field"]).default("file"),
  }).strict(), req.query);
  const {profile, keys} = await prisma.$transaction(async tx => {
    const file = await tx.profileFile.findFirst({
      where: {id: String(req.params.id), profile: {role, userId: session.userId, user: {tenantId: session.tenantId, role}}},
      include: {profile: true},
    });
    if (!file) throw new ApiError(404, "FILE_NOT_FOUND", "File not found.");
    if (file.profile.revision !== revision) throw conflict();
    const [parent, child] = file.field.split(".");
    if (scope === "field" && (child || file.category === "PORTFOLIO"))
      throw new ApiError(422, "INVALID_SCOPE", "Remove one attachment at a time.");
    await bump(tx, file.profile, session.userId, editState(file.profile.verification), "Profile file removed");
    if (child) {
      const current = await snapshot(tx, file.profileId, session.tenantId);
      const rows = current.values[parent];
      if (Array.isArray(rows) && rows.some(row => row?.[child] === file.id)) {
        await saveDetail(tx, role, file.profileId, {
          [parent]: rows.map(row => row?.[child] === file.id ? {...row, [child]: null} : row),
        });
      }
    }
    const where = scope === "field" ? {profileId: file.profileId, field: file.field} : {id: file.id};
    const removed = await tx.profileFile.findMany({where, select: {storageKey: true}});
    await tx.profileFile.deleteMany({where});
    if (role === "BLUE_COLLAR_WORKER" && file.field === "portfolio") await syncWorkerListing(tx, file.profileId);
    return {profile: await snapshot(tx, file.profileId, session.tenantId), keys: removed};
  });
  for (const {storageKey} of keys) {
    await unlink(resolve(root, storageKey)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") logger.warn("Removed profile file needs storage cleanup", {storageKey});
    });
  }
  sendSuccess(res, profile);
}));
profileFiles.get(
  "/:id",
  asyncHandler(async (req, res, next) => {
    const file = await prisma.profileFile.findUnique({
      where: { id: String(req.params.id) },
      include: {
        profile: {
          include: {
            user: { select: { role: true, tenantId: true, status: true } },
          },
        },
      },
    });
    const missing = new ApiError(404, "FILE_NOT_FOUND", "File not found.");
    if (!file) throw missing;
    const { profile: p } = file;
    const session = req.session;
    const owner = session?.userId === p.userId && session.role === p.role;
    const admin =
      session?.role === "ADMIN" && session.tenantId === p.user.tenantId;
    const publisherCover =
      file.field === "cover" &&
      file.category === "IMAGE" &&
      p.verification !== "SUSPENDED" &&
      (await prisma.workspaceItem.count({
        where: {
          tenantId: p.user.tenantId,
          ownerId: p.userId,
          collection: "PROPERTIES",
          status: "PUBLISHED",
          publicAt: { not: null },
        },
      })) > 0;
    const approvedWorkerPortfolio=p.role==='BLUE_COLLAR_WORKER'&&file.field==='portfolio'&&file.category==='PORTFOLIO'&&(await workerPublicPortfolio(prisma,p.user.tenantId,p.userId)).some(row=>row.id===file.id);
    const publicImage =
      file.visibility === "PUBLIC" &&
      (p.verification === "VERIFIED"&&p.role!=='BLUE_COLLAR_WORKER' || publisherCover || approvedWorkerPortfolio) &&
      p.role === p.user.role &&
      p.user.status === "ACTIVE" &&
      p.user.tenantId === (session?.tenantId ?? env.PUBLIC_TENANT_ID);
    if (!owner && !admin) {
      if (!publicImage) throw missing;
      if (file.category !== "PORTFOLIO") {
        const latest = await prisma.profileFile.findFirst({
          where: { profileId: p.id, field: file.field },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: { id: true },
        });
        if (latest?.id !== file.id) throw missing;
      }
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (file.visibility === "PROTECTED") res.attachment(file.originalName);
    res
      .type(file.mime)
      .sendFile(
        resolve(root, file.storageKey),
        { cacheControl: false },
        (err) => {
          if (err) next(missing);
        },
      );
  }),
);
