-- Keep a provider's availability choice separate from booking-derived availability.
ALTER TABLE "WorkerProfile" ADD COLUMN "availabilityPreference" TEXT;
