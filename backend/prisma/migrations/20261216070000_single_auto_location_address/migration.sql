BEGIN;
ALTER TABLE "User" ADD COLUMN "locationAddressInitializedAt" TIMESTAMP(3);

-- Existing address books are already initialized; preserve every saved row.
UPDATE "User" u
SET "locationAddressInitializedAt" = initial."createdAt"
FROM (
  SELECT "userId", MIN("createdAt") AS "createdAt"
  FROM "UserAddress"
  GROUP BY "userId"
) initial
WHERE u.id = initial."userId";
COMMIT;
