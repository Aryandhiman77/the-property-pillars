-- Optional fields on the existing profile; no identities or pricing values are rewritten.
ALTER TABLE "WorkerProfile" ADD COLUMN "workerType" TEXT,
 ADD COLUMN "teamSize" INTEGER,
 ADD COLUMN "rates" JSONB NOT NULL DEFAULT '[]';
