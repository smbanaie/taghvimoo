-- Forward-compatible migration: OPERATOR role, BusinessMember deactivation metadata,
-- BusinessInvitation lifecycle table, and explicit OWNER BusinessMember backfill.

ALTER TYPE "BusinessMemberRole" ADD VALUE IF NOT EXISTS 'OPERATOR';

DO $$ BEGIN
  CREATE TYPE "BusinessInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "BusinessMember"
  ADD COLUMN IF NOT EXISTS "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deactivatedByMemberId" TEXT;

CREATE TABLE IF NOT EXISTS "BusinessInvitation" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "branchId" TEXT,
  "phoneNumber" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "specialtyTitle" TEXT,
  "role" "BusinessMemberRole" NOT NULL DEFAULT 'OPERATOR',
  "isBookable" BOOLEAN NOT NULL DEFAULT false,
  "tokenHash" TEXT NOT NULL,
  "status" "BusinessInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "invitedByMemberId" TEXT,
  "acceptedByUserId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "BusinessInvitation_tokenHash_key" ON "BusinessInvitation"("tokenHash");
CREATE INDEX IF NOT EXISTS "BusinessInvitation_businessId_status_createdAt_idx" ON "BusinessInvitation"("businessId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "BusinessInvitation_phoneNumber_status_idx" ON "BusinessInvitation"("phoneNumber", "status");
CREATE INDEX IF NOT EXISTS "BusinessInvitation_expiresAt_idx" ON "BusinessInvitation"("expiresAt");

DO $$ BEGIN
  ALTER TABLE "BusinessInvitation"
    ADD CONSTRAINT "BusinessInvitation_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "BusinessInvitation"
    ADD CONSTRAINT "BusinessInvitation_branchId_fkey"
    FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "BusinessInvitation"
    ADD CONSTRAINT "BusinessInvitation_invitedByMemberId_fkey"
    FOREIGN KEY ("invitedByMemberId") REFERENCES "BusinessMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "BusinessInvitation"
    ADD CONSTRAINT "BusinessInvitation_acceptedByUserId_fkey"
    FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Backfill explicit active OWNER membership rows for any business missing one
INSERT INTO "BusinessMember" (
  "id",
  "businessId",
  "userId",
  "role",
  "displayName",
  "specialtyTitle",
  "isBookable",
  "isActive",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  b."id",
  b."ownerId",
  'OWNER'::"BusinessMemberRole",
  COALESCE(u."name", b."name"),
  'مالک کسب‌وکار',
  true,
  true,
  b."createdAt",
  NOW()
FROM "Business" b
JOIN "User" u ON u."id" = b."ownerId"
WHERE NOT EXISTS (
  SELECT 1
  FROM "BusinessMember" m
  WHERE m."businessId" = b."id"
    AND m."userId" = b."ownerId"
);
