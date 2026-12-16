-- Normal enquiries and instant requests share the same worker booking slot.
-- Keep prior migrations intact; strengthen the previous instant-only index.
CREATE UNIQUE INDEX "SkilledWorkerService_one_active_worker"
ON "SkilledWorkerService" ("workerId")
WHERE status IN ('ACCEPTED','EN_ROUTE','ARRIVED');
DROP INDEX "SkilledWorkerService_one_active_instant";

ALTER TABLE "WorkerProfile" ALTER COLUMN "availability" SET DEFAULT 'Available Now';
UPDATE "WorkerProfile" w SET "availability" = CASE WHEN EXISTS (
  SELECT 1 FROM "SkilledWorkerService" s
  WHERE s."workerProfileId"=w."profileId" AND s.status IN ('ACCEPTED','EN_ROUTE','ARRIVED')
) THEN 'Busy' ELSE 'Available Now' END;

WITH availability AS (
  SELECT p."userId", EXISTS (
    SELECT 1 FROM "SkilledWorkerService" s
    WHERE s."workerId"=p."userId" AND s.status IN ('ACCEPTED','EN_ROUTE','ARRIVED')
  ) AS busy FROM "DomainProfile" p WHERE p.role='BLUE_COLLAR_WORKER'
)
UPDATE "WorkspaceItem" listing SET
  status=CASE WHEN availability.busy THEN 'BUSY' ELSE 'AVAILABLE' END,
  data=listing.data || jsonb_build_object('availableNow',NOT availability.busy,'availableFrom',NULL),
  "updatedAt"=CURRENT_TIMESTAMP
FROM availability
WHERE listing."ownerId"=availability."userId" AND listing.collection='WORKER_PROFILES'
AND listing.status IN ('AVAILABLE','BUSY');
