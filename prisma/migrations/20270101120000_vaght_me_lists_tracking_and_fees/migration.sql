-- Forward-compatible PostgreSQL migration for وقت من (Vaght.Me):
-- 3% standard / 5% pro fee tier, customer default/custom business lists, and user activity tracking.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'FeeTier') THEN
    CREATE TYPE "FeeTier" AS ENUM ('STANDARD_3PCT', 'PRO_5PCT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ActivityEventType') THEN
    CREATE TYPE "ActivityEventType" AS ENUM (
      'SEARCH',
      'BUSINESS_CLICK',
      'BUSINESS_VIEW',
      'LIST_ADD',
      'LIST_REMOVE',
      'BOOKING_INITIATED'
    );
  END IF;
END $$;

ALTER TABLE "Business"
  ALTER COLUMN "platformFeeRateBps" SET DEFAULT 300;

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "feeTier" "FeeTier" NOT NULL DEFAULT 'STANDARD_3PCT';

CREATE TABLE IF NOT EXISTS "UserBusinessList" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "description" TEXT,
  "colorTag" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserBusinessList_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserBusinessList_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserBusinessList_userId_name_key" ON "UserBusinessList"("userId", "name");
CREATE INDEX IF NOT EXISTS "UserBusinessList_userId_isDefault_idx" ON "UserBusinessList"("userId", "isDefault");

CREATE TABLE IF NOT EXISTS "UserBusinessListItem" (
  "id" TEXT NOT NULL,
  "listId" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "note" TEXT,
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "lastBookedAt" TIMESTAMP(3),
  "lastBookedServiceTitle" TEXT,
  "bookingCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UserBusinessListItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserBusinessListItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "UserBusinessList"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "UserBusinessListItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "UserBusinessListItem_listId_businessId_key" ON "UserBusinessListItem"("listId", "businessId");
CREATE INDEX IF NOT EXISTS "UserBusinessListItem_listId_lastBookedAt_idx" ON "UserBusinessListItem"("listId", "lastBookedAt");
CREATE INDEX IF NOT EXISTS "UserBusinessListItem_businessId_idx" ON "UserBusinessListItem"("businessId");

CREATE TABLE IF NOT EXISTS "UserActivityEvent" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "visitorId" TEXT,
  "eventType" "ActivityEventType" NOT NULL,
  "businessId" TEXT,
  "query" TEXT,
  "city" TEXT,
  "categoryId" TEXT,
  "metadataJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserActivityEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserActivityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "UserActivityEvent_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "UserActivityEvent_userId_createdAt_idx" ON "UserActivityEvent"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "UserActivityEvent_visitorId_createdAt_idx" ON "UserActivityEvent"("visitorId", "createdAt");
CREATE INDEX IF NOT EXISTS "UserActivityEvent_businessId_eventType_createdAt_idx" ON "UserActivityEvent"("businessId", "eventType", "createdAt");
CREATE INDEX IF NOT EXISTS "UserActivityEvent_eventType_createdAt_idx" ON "UserActivityEvent"("eventType", "createdAt");
