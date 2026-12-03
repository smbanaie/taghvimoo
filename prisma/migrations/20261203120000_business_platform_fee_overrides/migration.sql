-- Per-business platform fee overrides & fee discount snapshots for Bookings, Memberships, and PaymentTransactions
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "platformFeeRateBps" INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS "platformFeeExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "platformFeeNote" TEXT;

ALTER TABLE "CustomerMembership"
  ADD COLUMN IF NOT EXISTS "basePlatformFeeToman" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "platformFeeDiscountToman" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "platformFeeToman" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Booking"
  ADD COLUMN IF NOT EXISTS "basePlatformFeeToman" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "platformFeeDiscountToman" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "PaymentTransaction"
  ADD COLUMN IF NOT EXISTS "basePlatformFeeToman" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "platformFeeDiscountToman" INTEGER NOT NULL DEFAULT 0;
