import { Router } from "express";
import { z } from "zod";
import { normalizeContactPhone } from "@the-property-pillar/contracts";
import { prisma as db } from "../database/prisma.js";
import { parseInput } from "../helpers/parse-input.js";
import { sendSuccess } from "../helpers/api-response.js";
import { asyncHandler } from "../utils/async-handler.js";
import { ApiError } from "../utils/api-error.js";
import { syncWorkerAddress } from "../profiles/address-location.js";

export const addressSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    mobile: z
      .string()
      .transform(normalizeContactPhone)
      .refine(
        (s): s is string => Boolean(s),
        "Enter a valid mobile number with country code.",
      ),
    addressLine1: z.string().trim().min(3).max(300),
    addressLine2: z.string().trim().max(300).default(""),
    landmark: z.string().trim().min(1, "Enter a landmark.").max(200),
    city: z.string().trim().min(2).max(120),
    county: z.string().trim().max(120).default(""),
    state: z.string().trim().max(120).default(""),
    countryCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
    postalCode: z.string().trim().min(1, "Enter a postal code.").max(20),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracy: z.number().positive().max(10000).nullable().default(null),
    source: z.enum(["GPS", "MANUAL"]).default("MANUAL"),
    isDefault: z.boolean().default(false),
    pinConfirmed: z.literal(true),
  })
  .strict();
export const accountAddresses = Router();
accountAddresses.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
accountAddresses.get(
  "/",
  asyncHandler(async (req, res) => {
    const session = req.session!;
    const [items,user]=await Promise.all([
      db.userAddress.findMany({where:{tenantId:session.tenantId,userId:session.userId},orderBy:[{isDefault:"desc"},{createdAt:"asc"}]}),
      db.user.findUniqueOrThrow({where:{id:session.userId},select:{locationAddressInitializedAt:true}}),
    ]);
    sendSuccess(res, {
      items,autoSaveEligible:items.length===0&&!user.locationAddressInitializedAt,
    });
  }),
);
accountAddresses.post(
  "/from-location",
  asyncHandler(async (req, res) => {
    const session = req.session!;
    const input = parseInput(
      addressSchema
        .pick({
          addressLine1: true,
          addressLine2: true,
          landmark: true,
          city: true,
          county: true,
          state: true,
          countryCode: true,
          postalCode: true,
          latitude: true,
          longitude: true,
          accuracy: true,
        })
        .extend({
          accuracy: z
            .number()
            .positive()
            .max(
              1000,
              "Choose a location before automatically saving an address.",
            ),
          addressLine1: z.string().trim().max(300).default(""),
          landmark: z.string().trim().max(200).default(""),
          city: z.string().trim().max(120).default(""),
        })
        .strict(),
      req.body,
    );
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
      const addresses = await tx.userAddress.findMany({
        where: { userId: session.userId, tenantId: session.tenantId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      });
      const user = await tx.user.findUniqueOrThrow({
        where: { id: session.userId },
        select: { fullName: true, phone: true,locationAddressInitializedAt:true },
      });
      // Seeding happens once per account. Every later addition/edit is explicit,
      // even after the user deletes the final saved address.
      if(addresses.length||user.locationAddressInitializedAt){
        if(!user.locationAddressInitializedAt)await tx.user.update({where:{id:session.userId},data:{locationAddressInitializedAt:new Date()}});
        return {address:addresses[0]??null,created:false,autoSaveEligible:false};
      }
      const address = await tx.userAddress.create({
        data: {
          ...input,
          name: user.fullName,
          mobile: user.phone ?? "",
          source: "GPS",
          isDefault: addresses.length === 0,
          pinConfirmed: input.accuracy <= 50,
          userId: session.userId,
          tenantId: session.tenantId,
        },
      });
      await tx.user.update({where:{id:session.userId},data:{locationAddressInitializedAt:new Date()}});
      await syncWorkerAddress(tx, session.userId, session.tenantId);
      return { address, created: true,autoSaveEligible:false };
    });
    sendSuccess(res, result, result.created ? 201 : 200);
  }),
);
accountAddresses.post(
  "/",
  asyncHandler(async (req, res) => {
    const session = req.session!,
      { pinConfirmed: _confirmed, ...input } = parseInput(
        addressSchema,
        req.body,
      );
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
      const count = await tx.userAddress.count({
        where: { tenantId: session.tenantId, userId: session.userId },
      });
      if (count >= 20)
        throw new ApiError(
          422,
          "ADDRESS_LIMIT",
          "You can save up to 20 addresses. Edit or remove an existing address.",
        );
      const isDefault = input.isDefault || count === 0;
      if (isDefault)
        await tx.userAddress.updateMany({
          where: { userId: session.userId, isDefault: true },
          data: { isDefault: false },
        });
      const address = await tx.userAddress.create({
        data: {
          ...input,
          pinConfirmed: true,
          isDefault,
          userId: session.userId,
          tenantId: session.tenantId,
        },
      });
      await tx.user.updateMany({where:{id:session.userId,locationAddressInitializedAt:null},data:{locationAddressInitializedAt:new Date()}});
      await syncWorkerAddress(tx, session.userId, session.tenantId);
      return address;
    });
    sendSuccess(res, row, 201);
  }),
);
accountAddresses.patch(
  "/:id/default",
  asyncHandler(async (req, res) => {
    const session = req.session!,
      id = String(req.params.id),
      { updatedAt } = parseInput(
        z.object({ updatedAt: z.string().datetime() }).strict(),
        req.body,
      );
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
      const previous = await tx.userAddress.findFirst({
        where: { id, userId: session.userId, tenantId: session.tenantId },
      });
      if (!previous)
        throw new ApiError(
          404,
          "ADDRESS_NOT_FOUND",
          "This saved address is unavailable.",
        );
      if (previous.updatedAt.toISOString() !== updatedAt)
        throw new ApiError(
          409,
          "ADDRESS_CHANGED",
          "This address changed. Reload your addresses and try again.",
        );
      if (previous.isDefault) return previous;
      await tx.userAddress.updateMany({
        where: { userId: session.userId, isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
      const address = await tx.userAddress.update({
        where: { id },
        data: { isDefault: true },
      });
      await syncWorkerAddress(tx, session.userId, session.tenantId);
      return address;
    });
    sendSuccess(res, row);
  }),
);
accountAddresses.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const session = req.session!,
      {
        updatedAt,
        pinConfirmed: _confirmed,
        ...input
      } = parseInput(
        addressSchema.extend({ updatedAt: z.string().datetime() }),
        req.body,
      ),
      id = String(req.params.id);
    const row = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
      const previous = await tx.userAddress.findFirst({
        where: { id, userId: session.userId, tenantId: session.tenantId },
      });
      if (!previous)
        throw new ApiError(
          404,
          "ADDRESS_NOT_FOUND",
          "This saved address is unavailable.",
        );
      if (previous.updatedAt.toISOString() !== updatedAt)
        throw new ApiError(
          409,
          "ADDRESS_CHANGED",
          "This address changed in another window. Reload your addresses and try again.",
        );
      if (input.isDefault)
        await tx.userAddress.updateMany({
          where: { userId: session.userId, isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      const address = await tx.userAddress.update({
        where: { id },
        data: { ...input, pinConfirmed:true, isDefault: input.isDefault || previous.isDefault },
      });
      await syncWorkerAddress(tx, session.userId, session.tenantId);
      return address;
    });
    sendSuccess(res, row);
  }),
);
accountAddresses.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const session = req.session!,
      id = String(req.params.id);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${session.userId} AND "tenantId"=${session.tenantId} FOR UPDATE`;
      const previous = await tx.userAddress.findFirst({
        where: { id, userId: session.userId, tenantId: session.tenantId },
      });
      if (!previous)
        throw new ApiError(
          404,
          "ADDRESS_NOT_FOUND",
          "This saved address is unavailable.",
        );
      await tx.user.updateMany({where:{id:session.userId,locationAddressInitializedAt:null},data:{locationAddressInitializedAt:new Date()}});
      await tx.userAddress.delete({ where: { id } });
      if (previous.isDefault) {
        const next = await tx.userAddress.findFirst({
          where: { userId: session.userId, tenantId: session.tenantId },
          orderBy: { createdAt: "asc" },
        });
        if (next)
          await tx.userAddress.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
      }
      await syncWorkerAddress(tx, session.userId, session.tenantId);
    });
    sendSuccess(res, { deleted: true });
  }),
);
