ALTER TABLE "User" ADD COLUMN "privateLocation" JSONB;
ALTER TABLE "SkilledWorkerService"
  ADD COLUMN "contactWorkflow" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "contactSource" TEXT NOT NULL DEFAULT 'HIRE',
  ADD COLUMN "customerLocation" JSONB,
  ADD COLUMN "acceptanceLocation" JSONB,
  ADD COLUMN "destinationSource" TEXT NOT NULL DEFAULT 'MANUAL';
-- Existing requests and their history remain intact. All new unified contact
-- requests use this constraint; legacy unresolved requests are reused first.
CREATE UNIQUE INDEX "SkilledWorkerService_one_contact_request"
 ON "SkilledWorkerService" ("tenantId","requesterId","workerId")
 WHERE "contactWorkflow" AND status IN ('PENDING','ACCEPTED','EN_ROUTE','ARRIVED');
CREATE INDEX "SkilledWorkerService_contact_lookup"
 ON "SkilledWorkerService" ("tenantId","requesterId","workerId","createdAt" DESC);
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_contact_source_check"
 CHECK ("contactSource" IN ('HIRE','CALL','SHOW_NUMBER'));
