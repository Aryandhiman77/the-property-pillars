-- Add metadata to the existing dictionary. IDs, codes, parents and references stay intact.
ALTER TABLE "MasterItem" ADD COLUMN "catalogue" JSONB NOT NULL DEFAULT '{}';
