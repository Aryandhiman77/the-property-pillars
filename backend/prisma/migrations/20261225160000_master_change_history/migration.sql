CREATE TABLE "MasterItemChange" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "masterId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MasterItemChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MasterItemChange_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MasterItemChange_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "MasterItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "MasterItemChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "MasterItemChange_tenantId_masterId_createdAt_id_idx" ON "MasterItemChange"("tenantId", "masterId", "createdAt", "id");
