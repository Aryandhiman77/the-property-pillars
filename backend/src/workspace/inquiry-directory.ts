import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { WorkspaceSession } from "./types.js";
import { workspacePrisma as db } from "./db.js";

export const enquiryCategories = {
  PROPERTIES: "Properties",
  MATERIALS: "Materials",
  DEALERS: "Property dealers",
  BUILDERS: "Builders & projects",
  MATERIAL_VENDORS: "Material vendors",
  PROFESSIONALS: "Professionals",
  SKILLED_WORKERS: "Skilled workers",
  JOBS: "Jobs",
  OTHER: "Other",
} as const;
export const enquiryDirectoryQuery = z
  .object({
    direction: z.enum(["INCOMING", "MY_REQUESTS"]).default("INCOMING"),
    category: z
      .enum([
        "ALL",
        ...(Object.keys(enquiryCategories) as [
          keyof typeof enquiryCategories,
          ...(keyof typeof enquiryCategories)[],
        ]),
      ])
      .default("ALL"),
    status: z.string().trim().max(50).default(""),
    q: z.string().trim().max(160).default(""),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();

export async function enquiryDirectory(
  session: WorkspaceSession,
  query: z.infer<typeof enquiryDirectoryQuery>,
) {
  const direction =
    query.direction === "INCOMING"
      ? Prisma.sql`i."targetUserId"=${session.userId}`
      : Prisma.sql`i."ownerId"=${session.userId}`;
  const category = Prisma.sql`CASE
    WHEN p.collection='MATERIAL_PRODUCTS' OR i.data ? 'materialProductId' THEN 'MATERIALS'
    WHEN p.collection='WORKER_PROFILES' OR i.data ? 'workerProfileId' OR i.data->>'source'='SKILLED_SERVICE' THEN 'SKILLED_WORKERS'
    WHEN p.collection='PROPERTIES' OR i.data ? 'propertyId' THEN 'PROPERTIES'
    WHEN p.collection='BUILDER_PROJECTS' OR i.data ? 'projectId' THEN 'BUILDERS'
    WHEN p.collection='DEALER_PROFILES' THEN 'DEALERS'
    WHEN p.collection='SERVICE_PROFILES' THEN 'PROFESSIONALS'
    WHEN p.collection='JOBS' OR i.data ? 'jobId' THEN 'JOBS'
    WHEN target.role='VENDOR' THEN 'MATERIAL_VENDORS'
    WHEN target.role='DEALER' THEN 'DEALERS'
    WHEN target.role='BUILDER' THEN 'BUILDERS'
    WHEN target.role='PROFESSIONAL' THEN 'PROFESSIONALS'
    WHEN target.role='BLUE_COLLAR_WORKER' THEN 'SKILLED_WORKERS'
    WHEN i.collection='PROPERTY_INQUIRIES' THEN 'PROPERTIES' ELSE 'OTHER' END`;
  const scoped = Prisma.sql`WITH scoped AS (SELECT i.id,i.status,i."updatedAt",${category} AS category FROM "WorkspaceItem" i
    LEFT JOIN "WorkspaceItem" p ON p.id=i."parentId" AND p."tenantId"=i."tenantId"
    LEFT JOIN "User" target ON target.id=i."targetUserId" AND target."tenantId"=i."tenantId"
    LEFT JOIN "User" requester ON requester.id=i."ownerId" AND requester."tenantId"=i."tenantId"
    WHERE i."tenantId"=${session.tenantId} AND i.collection IN ('PROPERTY_INQUIRIES','SERVICE_INQUIRIES') AND ${direction}
    AND (${!query.q} OR i.title ILIKE ${"%" + query.q + "%"} OR i.description ILIKE ${"%" + query.q + "%"} OR i.data->>'message' ILIKE ${"%" + query.q + "%"} OR requester."fullName" ILIKE ${"%" + query.q + "%"} OR target."fullName" ILIKE ${"%" + query.q + "%"}))`;
  const byCategory =
    query.category === "ALL"
      ? Prisma.empty
      : Prisma.sql`AND category=${query.category}`;
  const byStatus = query.status
    ? Prisma.sql`AND status=${query.status}`
    : Prisma.empty;
  const [total, rows, categories, statuses] = await db.$transaction([
    db.$queryRaw<{ count: bigint }[]>(
      Prisma.sql`${scoped} SELECT count(*) AS count FROM scoped WHERE true ${byCategory} ${byStatus}`,
    ),
    db.$queryRaw<{ id: string; category: keyof typeof enquiryCategories }[]>(
      Prisma.sql`${scoped} SELECT id,category FROM scoped WHERE true ${byCategory} ${byStatus} ORDER BY "updatedAt" DESC,id DESC LIMIT 20 OFFSET ${(query.page - 1) * 20}`,
    ),
    db.$queryRaw<{ category: keyof typeof enquiryCategories; count: bigint }[]>(
      Prisma.sql`${scoped} SELECT category,count(*) AS count FROM scoped WHERE true ${byStatus} GROUP BY category`,
    ),
    db.$queryRaw<{ status: string; count: bigint }[]>(
      Prisma.sql`${scoped} SELECT status,count(*) AS count FROM scoped WHERE true ${byCategory} GROUP BY status`,
    ),
  ]);
  const items = await db.workspaceItem.findMany({
    where: {
      tenantId: session.tenantId,
      id: { in: rows.map((row) => row.id) },
      ...(query.direction === "INCOMING"
        ? { targetUserId: session.userId }
        : { ownerId: session.userId }),
    },
    include: {
      owner: { select: { fullName: true } },
      targetUser: { select: { fullName: true } },
    },
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  return {
    total: Number(total[0]?.count ?? 0),
    page: query.page,
    pageSize: 20,
    categories: categories.map((row) => ({
      value: row.category,
      label: enquiryCategories[row.category],
      count: Number(row.count),
    })),
    statuses: statuses.map((row) => ({
      value: row.status,
      count: Number(row.count),
    })),
    items: rows.flatMap((row) => {
      const item = byId.get(row.id);
      return item
        ? [
            {
              item,
              category: row.category,
              categoryLabel: enquiryCategories[row.category],
              counterparty:
                query.direction === "INCOMING"
                  ? item.owner?.fullName
                  : item.targetUser?.fullName,
            },
          ]
        : [];
    }),
  };
}
