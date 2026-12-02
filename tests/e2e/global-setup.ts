// tests/e2e/global-setup.ts
// Resets E2E fixtures so listing and availability assertions do not depend on
// how many times the suite has been executed.
//
// Kept intact: the seeded demo businesses/users (`prisma/seed.ts`).
// Removed on every run:
//   - businesses created by tests (slug prefixes below) and all their data
//   - leftover bookings for the seeded demo businesses and the demo host,
//     which would otherwise fill every slot after a few runs
//
// Set E2E_KEEP_DATA=1 to skip the reset (for example when debugging).
import { PrismaClient } from '@prisma/client'

const TEST_SLUG_PREFIXES = [
  'clinic-',
  'gym-',
  'p2-biz-',
  'ref-biz-',
  'p3-notes-',
  'p4-audit-',
  'e2e-',
]

const SEEDED_SLUGS = [
  'barbershop-farsi',
  'dr-rad-dental',
  'sepahram-data',
  'oxygen-pilates-club',
  'private-exec-coaching',
]

const DEMO_HOST_ID = 'demo-host'

export default async function globalSetup() {
  if (process.env.E2E_KEEP_DATA === '1') return

  const prisma = new PrismaClient()
  try {
    const [stale, seeded] = await Promise.all([
      prisma.business.findMany({
        where: {
          OR: TEST_SLUG_PREFIXES.map((prefix) => ({
            slug: { startsWith: prefix },
          })),
        },
        select: { id: true },
      }),
      prisma.business.findMany({
        where: { slug: { in: SEEDED_SLUGS } },
        select: { id: true },
      }),
    ])

    const staleIds = stale.map((b) => b.id)
    const seededIds = seeded.map((b) => b.id)
    const cleanupIds = Array.from(new Set([...staleIds, ...seededIds]))

    const allServices = await prisma.eventType.findMany({
      where: { businessId: { in: cleanupIds } },
      select: { id: true, businessId: true },
    })
    const allServiceIds = allServices.map((s) => s.id)
    const staleServiceIds = allServices
      .filter((s) => s.businessId && staleIds.includes(s.businessId))
      .map((s) => s.id)

    const bookings = await prisma.booking.findMany({
      where: {
        OR: [
          { businessId: { in: cleanupIds } },
          { eventTypeId: { in: allServiceIds } },
          { userId: DEMO_HOST_ID },
        ],
      },
      select: { id: true },
    })
    const bookingIds = bookings.map((b) => b.id)

    // Dependency order: RESTRICT children first, then aggregates, then rows.
    // Only `staleIds` businesses are deleted at the end; seeded businesses are
    // cleared of bookings/ledger data but kept.
    await prisma.$transaction([
      prisma.ledgerEntry.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.paymentTransaction.deleteMany({
        where: {
          OR: [
            { businessId: { in: cleanupIds } },
            { bookingId: { in: bookingIds } },
          ],
        },
      }),
      prisma.payoutRequest.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.businessAuditLog.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.clientNote.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.chatThread.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.bookingIntakeAnswer.deleteMany({
        where: { bookingId: { in: bookingIds } },
      }),
      prisma.rescheduleRequest.deleteMany({
        where: { bookingId: { in: bookingIds } },
      }),
      prisma.booking.deleteMany({ where: { id: { in: bookingIds } } }),
      prisma.customerMembership.deleteMany({
        where: { businessId: { in: cleanupIds } },
      }),
      prisma.membershipPlan.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.coupon.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.busyTime.deleteMany({ where: { businessId: { in: cleanupIds } } }),
      prisma.availability.deleteMany({
        where: { businessId: { in: staleIds } },
      }),
      prisma.serviceStaff.deleteMany({
        where: { serviceId: { in: staleServiceIds } },
      }),
      prisma.intakeFormField.deleteMany({
        where: { serviceId: { in: staleServiceIds } },
      }),
      prisma.eventType.deleteMany({ where: { businessId: { in: staleIds } } }),
      prisma.businessMember.deleteMany({
        where: { businessId: { in: staleIds } },
      }),
      prisma.branch.deleteMany({ where: { businessId: { in: staleIds } } }),
      prisma.business.deleteMany({ where: { id: { in: staleIds } } }),
    ])

    if (staleIds.length > 0 || bookingIds.length > 0) {
      console.log(
        `[e2e] reset fixtures: removed ${staleIds.length} test business(es) and ${bookingIds.length} leftover booking(s)`,
      )
    }
  } catch (error) {
    console.warn('[e2e] could not reset fixtures:', error)
  } finally {
    await prisma.$disconnect()
  }
}
