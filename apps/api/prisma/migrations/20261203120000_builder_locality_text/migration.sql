ALTER TABLE "BuilderProfile" ADD COLUMN "localityText" TEXT;

UPDATE "BuilderProfile" AS builder
SET "localityText" = master.name
FROM "ProfileChoice" AS choice
JOIN "MasterItem" AS master ON master.id = choice."masterId"
WHERE choice."profileId" = builder."profileId" AND choice.field = 'locality';
