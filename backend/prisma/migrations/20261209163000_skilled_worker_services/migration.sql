-- AlterTable
ALTER TABLE "AdvertiserReview" ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ADD COLUMN     "serviceId" TEXT;

-- CreateTable
CREATE TABLE "SkilledWorkerService" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "workerProfileId" TEXT NOT NULL,
    "workType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "destinationAddress" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "locality" TEXT NOT NULL,
    "landmark" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "instructions" TEXT,
    "addressConsentAt" TIMESTAMP(3),
    "travelSnapshot" BOOLEAN NOT NULL,
    "transportMode" TEXT,
    "serviceKey" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "enRouteAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancellationReason" TEXT,
    "otpNonce" TEXT,
    "otpDigest" TEXT,
    "otpExpiresAt" TIMESTAMP(3),
    "otpIssuedAt" TIMESTAMP(3),
    "otpAttempts" INTEGER NOT NULL DEFAULT 0,
    "otpLockedUntil" TIMESTAMP(3),
    "otpUsedAt" TIMESTAMP(3),

    CONSTRAINT "SkilledWorkerService_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkilledServiceTracking" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "authSessionId" TEXT NOT NULL,
    "publisherHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stoppedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SkilledServiceTracking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkilledServiceDelivery" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "sendEmail" BOOLEAN NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "mailSentAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttempt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkilledServiceDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SkilledWorkerService_reference_key" ON "SkilledWorkerService"("reference");

-- CreateIndex
CREATE INDEX "SkilledWorkerService_tenantId_requesterId_status_createdAt__idx" ON "SkilledWorkerService"("tenantId", "requesterId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "SkilledWorkerService_tenantId_workerId_status_createdAt_id_idx" ON "SkilledWorkerService"("tenantId", "workerId", "status", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SkilledWorkerService_tenantId_requesterId_idempotencyKey_key" ON "SkilledWorkerService"("tenantId", "requesterId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "SkilledServiceTracking_serviceId_key" ON "SkilledServiceTracking"("serviceId");

-- CreateIndex
CREATE INDEX "SkilledServiceDelivery_failedAt_nextAttempt_leaseUntil_idx" ON "SkilledServiceDelivery"("failedAt", "nextAttempt", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "SkilledServiceDelivery_eventId_recipientId_key" ON "SkilledServiceDelivery"("eventId", "recipientId");

-- AddForeignKey
ALTER TABLE "AdvertiserReview" ADD CONSTRAINT "AdvertiserReview_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "SkilledWorkerService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_id_fkey" FOREIGN KEY ("id") REFERENCES "WorkspaceItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_workerProfileId_fkey" FOREIGN KEY ("workerProfileId") REFERENCES "WorkerProfile"("profileId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledServiceTracking" ADD CONSTRAINT "SkilledServiceTracking_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "SkilledWorkerService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledServiceDelivery" ADD CONSTRAINT "SkilledServiceDelivery_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "SkilledWorkerService"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledServiceDelivery" ADD CONSTRAINT "SkilledServiceDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "WorkspaceEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkilledServiceDelivery" ADD CONSTRAINT "SkilledServiceDelivery_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Database-level concurrency guarantees, intentionally maintained in SQL.
CREATE UNIQUE INDEX "SkilledWorkerService_one_active_instant" ON "SkilledWorkerService" ("workerId") WHERE mode='INSTANT' AND status IN ('ACCEPTED','EN_ROUTE','ARRIVED');
CREATE UNIQUE INDEX "SkilledWorkerService_unresolved_duplicate" ON "SkilledWorkerService" ("tenantId","requesterId","workerId","serviceKey") WHERE status IN ('PENDING','ACCEPTED','EN_ROUTE','ARRIVED');
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_status_check" CHECK (status IN ('PENDING','ACCEPTED','EN_ROUTE','ARRIVED','COMPLETED','REJECTED','CANCELLED'));
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_mode_check" CHECK (mode IN ('INSTANT','NORMAL'));
ALTER TABLE "SkilledWorkerService" ADD CONSTRAINT "SkilledWorkerService_destination_check" CHECK (mode <> 'INSTANT' OR ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180 AND "addressConsentAt" IS NOT NULL));
CREATE INDEX "AdvertiserReview_serviceId_idx" ON "AdvertiserReview" ("serviceId");

