CREATE TABLE "UserAddress" (
 "id" TEXT PRIMARY KEY, "tenantId" TEXT NOT NULL, "userId" TEXT NOT NULL,
 "name" TEXT NOT NULL, "mobile" TEXT NOT NULL, "addressLine1" TEXT NOT NULL,
 "addressLine2" TEXT NOT NULL DEFAULT '', "landmark" TEXT NOT NULL DEFAULT '',
 "city" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT '', "countryCode" TEXT NOT NULL,
 "postalCode" TEXT NOT NULL DEFAULT '', "latitude" DOUBLE PRECISION NOT NULL,
 "longitude" DOUBLE PRECISION NOT NULL, "accuracy" DOUBLE PRECISION,
 "source" TEXT NOT NULL DEFAULT 'MANUAL', "isDefault" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "UserAddress_userId_fkey" FOREIGN KEY("userId") REFERENCES "User"("id") ON DELETE CASCADE,
 CONSTRAINT "UserAddress_valid_pin" CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180),
 CONSTRAINT "UserAddress_pin_source" CHECK ("source" IN ('GPS','MANUAL'))
);
CREATE INDEX "UserAddress_tenantId_userId_createdAt_idx" ON "UserAddress"("tenantId","userId","createdAt");
CREATE UNIQUE INDEX "UserAddress_one_default" ON "UserAddress"("userId") WHERE "isDefault";
ALTER TABLE "SkilledWorkerService" ADD COLUMN "contactOnly" BOOLEAN NOT NULL DEFAULT false;
