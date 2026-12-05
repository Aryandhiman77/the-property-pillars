ALTER TABLE "DealerProfile"
  ADD COLUMN "establishedMonth" TEXT,
  ADD COLUMN "localityText" TEXT,
  ADD COLUMN "locationsServed" JSONB NOT NULL DEFAULT '[]';
UPDATE "DealerProfile" SET "establishedMonth" = "establishedYear"::text || '-01'
WHERE "establishedYear" BETWEEN 1800 AND EXTRACT(YEAR FROM CURRENT_DATE);
