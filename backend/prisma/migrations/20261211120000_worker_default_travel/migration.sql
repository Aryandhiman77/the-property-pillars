-- Workers use the instant-service travel flow by default. The profile no
-- longer exposes a travel preference, including for existing worker accounts.
ALTER TABLE "WorkerProfile" ALTER COLUMN "travel" SET DEFAULT true;
UPDATE "WorkerProfile" SET "travel" = true WHERE "travel" IS DISTINCT FROM true;
