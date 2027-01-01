-- Additive migration: private business passcode, consulting meeting URL & deposit %,
-- gym class attendance check-in, and walk-in/phone booking origin tracking.
ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "accessPasscodeHash" TEXT;
ALTER TABLE "EventType" ADD COLUMN IF NOT EXISTS "meetingUrl" TEXT;
ALTER TABLE "EventType" ADD COLUMN IF NOT EXISTS "depositPercent" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "meetingUrl" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "checkedInAt" TIMESTAMPTZ;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "bookingOrigin" TEXT;
