-- Forward-compatible migration adding optional branchId scoping to BusinessAuditLog
ALTER TABLE "BusinessAuditLog"
  ADD COLUMN IF NOT EXISTS "branchId" TEXT;

CREATE INDEX IF NOT EXISTS "BusinessAuditLog_businessId_branchId_createdAt_idx"
  ON "BusinessAuditLog"("businessId", "branchId", "createdAt");
