// prisma/seed.ts
// Seeds the demo dataset used by the marketplace, public booking pages, and the
// E2E suite into PostgreSQL.
//
// Single source of truth: the in-memory demo dataset in
// `src/lib/tenants/store.ts` (businesses, branches, staff, services, intake
// forms) plus `src/lib/availability/store.ts`. This script reads that state and
// upserts it into Prisma so DB mode and offline mode expose identical fixtures.
//
// Run: npm run db:seed
import { PrismaClient } from '@prisma/client'
import { getTenantMemState } from '../src/lib/tenants/store'
import { listAllServicesForHostOrBusinessesInMemory } from '../src/lib/event-types/store'
import { listAvailabilityByBusinessInMemory } from '../src/lib/availability/store'
import { listSeededTestUsersForStore } from '../src/lib/auth/test-accounts'

const prisma = new PrismaClient()

async function main() {
  const state = getTenantMemState()

  // ---- 1. Users -----------------------------------------------------------
  // The in-memory fixtures use synthetic ids (`seed-owner-salon`). Materialise
  // one real User per synthetic id, keyed by the member phone number.
  const userNameBySyntheticId = new Map<string, string>()
  const userPhoneBySyntheticId = new Map<string, string>()
  for (const member of Array.from(state.members.values())) {
    if (!userNameBySyntheticId.has(member.userId)) {
      userNameBySyntheticId.set(member.userId, member.displayName)
    }
    if (!userPhoneBySyntheticId.has(member.userId) && member.phoneNumber) {
      userPhoneBySyntheticId.set(member.userId, member.phoneNumber)
    }
  }

  const testAccounts = listSeededTestUsersForStore()
  const testAccountById = new Map(testAccounts.map((acc) => [acc.id, acc]))
  for (const acc of testAccounts) {
    if (!userNameBySyntheticId.has(acc.id)) {
      userNameBySyntheticId.set(acc.id, acc.name)
    }
    if (!userPhoneBySyntheticId.has(acc.id)) {
      userPhoneBySyntheticId.set(acc.id, acc.phoneNumber)
    }
  }

  const userIdMap = new Map<string, string>()
  const syntheticUserIds = new Set<string>([
    ...Array.from(state.businesses.values()).map((b) => b.ownerId),
    ...Array.from(state.members.values()).map((m) => m.userId),
    ...testAccounts.map((a) => a.id),
  ])
  let fallbackPhoneCounter = 1
  for (const syntheticId of Array.from(syntheticUserIds)) {
    if (userIdMap.has(syntheticId)) continue
    const phoneNumber =
      userPhoneBySyntheticId.get(syntheticId) ||
      `+98999000${String(fallbackPhoneCounter++).padStart(4, '0')}`
    const name =
      userNameBySyntheticId.get(syntheticId) ||
      state.businesses.get(syntheticId)?.name ||
      'کاربر نمونه'
    const platformRole = testAccountById.get(syntheticId)?.platformRole ?? 'USER'
    const user = await prisma.user.upsert({
      where: { phoneNumber },
      create: { phoneNumber, name, phoneVerified: true, platformRole },
      update: { name, platformRole },
    })
    userIdMap.set(syntheticId, user.id)
  }

  const realUserId = (syntheticId: string): string => {
    const id = userIdMap.get(syntheticId)
    if (!id) throw new Error(`Missing seeded user for ${syntheticId}`)
    return id
  }

  // ---- 2. Businesses & branches -------------------------------------------
  for (const business of Array.from(state.businesses.values())) {
    const data = {
      ownerId: realUserId(business.ownerId),
      name: business.name,
      slug: business.slug,
      categoryId: business.categoryId,
      description: business.description,
      headerType: business.headerType,
      headerImageUrl: business.headerImageUrl,
      presetThemeId: business.presetThemeId,
      logoUrl: business.logoUrl,
      isPublic: business.isPublic,
      status: business.status,
      requiresApprovalDefault: business.requiresApprovalDefault,
      allowCashPayment: business.allowCashPayment,
      allowOnlinePayment: business.allowOnlinePayment,
      platformFeeRateBps: business.platformFeeRateBps ?? null,
      platformFeeNote: business.platformFeeNote ?? null,
      createdAt: business.createdAt,
    }
    await prisma.business.upsert({
      where: { id: business.id },
      create: { id: business.id, ...data },
      update: data,
    })
  }

  for (const branch of Array.from(state.branches.values())) {
    const data = {
      businessId: branch.businessId,
      name: branch.name,
      city: branch.city,
      neighborhood: branch.neighborhood,
      address: branch.address,
      phone: branch.phone,
      isDefault: branch.isDefault,
      isActive: branch.isActive,
      createdAt: branch.createdAt,
    }
    await prisma.branch.upsert({
      where: { id: branch.id },
      create: { id: branch.id, ...data },
      update: data,
    })
  }

  // ---- 3. Business members ------------------------------------------------
  for (const member of Array.from(state.members.values())) {
    const data = {
      businessId: member.businessId,
      branchId: member.branchId,
      userId: realUserId(member.userId),
      role: member.role,
      displayName: member.displayName,
      specialtyTitle: member.specialtyTitle,
      bio: member.bio,
      avatarUrl: member.avatarUrl,
      isBookable: member.isBookable,
      isActive: member.isActive,
      deactivatedAt: member.deactivatedAt ?? null,
      deactivatedByMemberId: member.deactivatedByMemberId ?? null,
      createdAt: member.createdAt,
    }
    await prisma.businessMember.upsert({
      where: { id: member.id },
      create: { id: member.id, ...data },
      update: data,
    })
  }

  // ---- 4. Services (EventType) --------------------------------------------
  const businessIds = Array.from(state.businesses.keys())
  const services = new Map(
    Array.from(userIdMap.keys())
      .flatMap((syntheticId) =>
        listAllServicesForHostOrBusinessesInMemory(syntheticId, businessIds),
      )
      .filter((service) => service.businessId)
      .map((service) => [service.id, service]),
  )

  for (const service of Array.from(services.values())) {
    const data = {
      userId: realUserId(service.hostId),
      businessId: service.businessId,
      branchId: service.branchId,
      serviceKind: service.serviceKind,
      title: service.title,
      titleFa: service.titleFa,
      description: service.description,
      duration: service.duration,
      bufferBeforeMin: service.bufferBeforeMin,
      bufferAfterMin: service.bufferAfterMin,
      capacity: service.capacity,
      priceToman: service.priceToman,
      requiresApproval: service.requiresApproval,
      allowCash: service.allowCash,
      allowOnline: service.allowOnline,
      isActive: service.isActive,
      bookingMinLead: service.bookingMinLead,
      createdAt: service.createdAt,
    }
    await prisma.eventType.upsert({
      where: { id: service.id },
      create: { id: service.id, ...data },
      update: data,
    })
  }

  // ---- 5. Service ↔ staff assignments ------------------------------------
  for (const [serviceId, memberIds] of Array.from(state.serviceStaff.entries())) {
    if (!services.has(serviceId)) continue
    for (const memberId of memberIds) {
      if (!state.members.has(memberId)) continue
      await prisma.serviceStaff.upsert({
        where: { serviceId_memberId: { serviceId, memberId } },
        create: { serviceId, memberId },
        update: {},
      })
    }
  }

  // ---- 6. Intake form fields ---------------------------------------------
  for (const [serviceId, fields] of Array.from(state.intakeFields.entries())) {
    if (!services.has(serviceId)) continue
    for (const field of fields) {
      const data = {
        serviceId,
        key: field.key,
        labelFa: field.labelFa,
        fieldType: field.fieldType,
        optionsJson: field.options,
        isRequired: field.isRequired,
        sortOrder: field.sortOrder,
      }
      await prisma.intakeFormField.upsert({
        where: { id: field.id },
        create: { id: field.id, ...data },
        update: data,
      })
    }
  }

  // ---- 7. Weekly availability -------------------------------------------
  for (const businessId of businessIds) {
    for (const slot of listAvailabilityByBusinessInMemory(businessId)) {
      const data = {
        userId: realUserId(
          Array.from(state.members.values()).find((m) => m.id === slot.memberId)?.userId ??
            state.businesses.get(businessId)?.ownerId ??
            '',
        ),
        businessId,
        branchId: slot.branchId,
        memberId: slot.memberId,
        weekday: slot.weekday,
        startTime: slot.startTime,
        endTime: slot.endTime,
        isActive: slot.isActive,
      }
      await prisma.availability.upsert({
        where: { id: slot.id },
        create: { id: slot.id, ...data },
        update: data,
      })
    }
  }

  const counts = {
    users: userIdMap.size,
    businesses: state.businesses.size,
    branches: state.branches.size,
    members: state.members.size,
    services: services.size,
    intakeFields: Array.from(state.intakeFields.values()).reduce((n, f) => n + f.length, 0),
  }
  console.log('Seeded demo dataset:', counts)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
