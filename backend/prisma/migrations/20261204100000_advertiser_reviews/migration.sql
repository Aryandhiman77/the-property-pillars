CREATE TABLE "AdvertiserReview" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "advertiserId" TEXT NOT NULL,
  "reviewerId" TEXT NOT NULL,
  "inquiryId" TEXT NOT NULL,
  "stars" INTEGER NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdvertiserReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AdvertiserReview_stars_check" CHECK ("stars" BETWEEN 1 AND 5),
  CONSTRAINT "AdvertiserReview_not_self_check" CHECK ("advertiserId" <> "reviewerId"),
  CONSTRAINT "AdvertiserReview_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdvertiserReview_advertiserId_fkey" FOREIGN KEY ("advertiserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdvertiserReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AdvertiserReview_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "WorkspaceItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdvertiserReview_tenantId_advertiserId_reviewerId_key" ON "AdvertiserReview"("tenantId","advertiserId","reviewerId");
CREATE INDEX "AdvertiserReview_tenantId_advertiserId_createdAt_id_idx" ON "AdvertiserReview"("tenantId","advertiserId","createdAt","id");
