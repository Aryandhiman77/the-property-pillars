import type {Prisma} from "@prisma/client";
import {normalizeContactPhone} from "@the-property-pillar/contracts";
import {workspacePrisma} from "./db.js";

export async function materialContactAfterEnquiry(tenantId: string, materialId: string, requesterId: string, db: Prisma.TransactionClient = workspacePrisma) {
  const product = await db.workspaceItem.findFirst({where: {id: materialId, tenantId, collection: "MATERIAL_PRODUCTS",
    status: {in: ["PUBLISHED", "OUT_OF_STOCK"]}, publicAt: {not: null}, owner: {role: "VENDOR", status: "ACTIVE"}},
    select: {ownerId: true, data: true, owner: {select: {phone: true}}}});
  if (!product?.ownerId || !await db.workspaceItem.count({where: {tenantId, parentId: materialId, ownerId: requesterId,
    targetUserId: product.ownerId, collection: "SERVICE_INQUIRIES", status: {notIn: ["SPAM", "REJECTED", "CANCELLED"]}}})) return undefined;
  const data = product.data as {photoEnquiryPhone?: unknown};
  for (const value of [data.photoEnquiryPhone, product.owner?.phone]) {
    const phone = typeof value === "string" ? normalizeContactPhone(value) : undefined;
    if (phone && /^\+[1-9]\d{6,14}$/.test(phone)) return phone;
  }
  return undefined;
}
