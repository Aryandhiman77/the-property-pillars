import { Prisma } from "@prisma/client";
import { prisma } from "../database/prisma.js";
import { publicWorkerArea } from "../skilled-services/discovery.js";

// Only public city centroids are added. Publication, identity, contact and private pins are unchanged.
async function main() {
  let cursor: string | undefined,
    updated = 0,
    unknown = 0;
  while (true) {
    const rows = await prisma.workspaceItem.findMany({
      where: {
        collection: "WORKER_PROFILES",
        status: { in: ["AVAILABLE", "BUSY"] },
        publicAt: { not: null },
      },
      orderBy: { id: "asc" },
      take: 250,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, data: true, updatedAt: true },
    });
    if (!rows.length) break;
    for (const row of rows) {
      const data = row.data as Prisma.JsonObject,
        area = publicWorkerArea(data.city, data.countryCode, data.state);
      if (!area) {
        unknown++;
        continue;
      }
      if (
        data.publicLatitude === area.latitude &&
        data.publicLongitude === area.longitude
      )
        continue;
      const result = await prisma.workspaceItem.updateMany({
        where: { id: row.id, updatedAt: row.updatedAt },
        data: {
          data: {
            ...data,
            publicLatitude: area.latitude,
            publicLongitude: area.longitude,
          },
          updatedAt: row.updatedAt,
        },
      });
      updated += result.count;
    }
    cursor = rows.at(-1)!.id;
  }
  console.log(JSON.stringify({ updated, unknownArea: unknown }));
}
main()
  .catch((error) => {
    console.error(
      error instanceof Error
        ? error.message
        : "Worker centroid backfill failed",
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
