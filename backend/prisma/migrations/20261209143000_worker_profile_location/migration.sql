ALTER TABLE "WorkerProfile"
  ADD COLUMN "localityText" TEXT,
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION;

-- Preserve neighbourhoods selected before the locality became a text field.
UPDATE "WorkerProfile" w SET "localityText"=locations.names
FROM (
  SELECT c."profileId",string_agg(DISTINCT m.name,', ' ORDER BY m.name) AS names
  FROM "ProfileChoice" c JOIN "MasterItem" m ON m.id=c."masterId"
  WHERE c.field='localities' GROUP BY c."profileId"
) locations WHERE w."profileId"=locations."profileId" AND w."localityText" IS NULL;
