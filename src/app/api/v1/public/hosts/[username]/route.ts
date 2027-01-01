// src/app/api/v1/public/hosts/[username]/route.ts
// GET /api/v1/public/hosts/[username] -> resolve Business by slug (or User/Demo host)
// Returns business header, branches, bookable staff, and services with intakeFields.
import { NextRequest, NextResponse } from 'next/server'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { findUserByIdInMemory } from '@/lib/auth/user-store'
import { DEFAULT_EVENT_TYPES, DEMO_HOST_ID } from '@/lib/event-types/catalog'
import { listServicesForHost } from '@/lib/event-types/repository'
import { prisma } from '@/lib/prisma'
import { getCategoryById, resolveHeaderVisual } from '@/lib/tenants/presets'
import {
  getBusinessBySlug,
  getStaffIdsForService,
  listBranchesForBusiness,
  listIntakeFieldsForService,
  listStaffForBusiness,
} from '@/lib/tenants/repository'
import { listMembershipPlansForBusiness } from '@/lib/finance/repository'

export const dynamic = 'force-dynamic'

function formatTomanLabel(amount: number): string {
  if (!amount || amount <= 0) return 'رایگان'
  return `${new Intl.NumberFormat('fa-IR').format(amount)} تومان`
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { username: string } },
) {
  try {
    const rawSlug = decodeURIComponent(params.username || 'demo').trim()
    const normalized = rawSlug.toLowerCase()

    const normalizePublicId = (id: string) =>
      id.startsWith(`${DEMO_HOST_ID}:`) ? id.slice(DEMO_HOST_ID.length + 1) : id

    // 1. Check multi-tenant Business by slug first
    const business = normalized !== 'demo' ? await getBusinessBySlug(normalized) : null

    if (business) {
      if (business.status !== 'ACTIVE') {
        return NextResponse.json(
          { error: 'این صفحهٔ کسب‌وکار در حال حاضر غیرفعال است.' },
          { status: 404 },
        )
      }

      const [branches, staffList, rawServices, membershipPlans] = await Promise.all([
        listBranchesForBusiness(business.id),
        listStaffForBusiness(business.id),
        listServicesForHost(business.ownerId, business.id),
        listMembershipPlansForBusiness(business.id, true),
      ])

      const activeBranches = branches.filter((b) => b.isActive)
      const bookableStaff = staffList
        .filter((m) => m.isActive && m.isBookable)
        .map((m) => ({
          id: m.id,
          displayName: m.displayName,
          specialtyTitle: m.specialtyTitle,
          bio: m.bio,
          branchId: m.branchId,
        }))

      const activeServices = rawServices.filter((s) => s.isActive)
      const services = await Promise.all(
        activeServices.map(async (s) => ({
          id: s.id,
          title: s.title,
          titleFa: s.titleFa,
          description: s.description,
          durationMinutes: s.duration,
          bufferBeforeMin: s.bufferBeforeMin,
          bufferAfterMin: s.bufferAfterMin,
          capacity: s.capacity,
          serviceKind: s.serviceKind,
          priceToman: s.priceToman,
          priceLabel: formatTomanLabel(s.priceToman),
          requiresApproval: s.requiresApproval,
          allowCash: s.allowCash,
          allowOnline: s.allowOnline,
          depositPercent: s.depositPercent ?? 0,
          branchId: s.branchId,
          staffMemberIds: await getStaffIdsForService(s.id),
          intakeFields: await listIntakeFieldsForService(s.id),
        })),
      )

      const visual = resolveHeaderVisual(business)
      const category = getCategoryById(business.categoryId)

      return NextResponse.json({
        host: {
          id: business.ownerId,
          businessId: business.id,
          slug: business.slug,
          name: business.name,
          title: category?.nameFa || 'صفحهٔ رزرو اختصاصی',
          bio: business.description || 'رزرو آنلاین نوبت در time-table.ir',
          isPublic: business.isPublic,
          requiresPasscode: Boolean(business.accessPasscodeHash),
          headerType: business.headerType,
          headerImageUrl: visual.imageUrl,
          presetThemeId: business.presetThemeId,
          gradientClass: visual.theme.gradientClass,
          allowCashPayment: business.allowCashPayment,
          allowOnlinePayment: business.allowOnlinePayment,
        },
        branches: activeBranches,
        staff: bookableStaff,
        services,
        membershipPlans,
      })
    }

    // 2. Demo host path (preserved for P0 E2E and /book/demo)
    if (normalized === 'demo') {
      const customServices = await listServicesForHost(DEMO_HOST_ID)
      const activeServices = customServices.filter((s) => s.isActive)
      const customPublic = activeServices.map((s) => ({
        id: normalizePublicId(s.id),
        title: s.title,
        titleFa: s.titleFa,
        description: s.description,
        durationMinutes: s.duration,
        capacity: s.capacity,
        priceToman: s.priceToman,
        priceLabel: formatTomanLabel(s.priceToman),
        requiresApproval: s.requiresApproval,
        staffMemberIds: [] as string[],
        intakeFields: [],
      }))
      // Always expose the full demo catalog, even when the database only has a
      // subset of the catalog rows (e.g. `consultation` but not `followup`).
      const services = [
        ...DEFAULT_EVENT_TYPES.map(
          (e) =>
            customPublic.find((s) => s.id === e.id) ?? {
              id: e.id,
              title: e.title,
              titleFa: e.titleFa,
              description: '',
              durationMinutes: e.durationMinutes,
              capacity: 1,
              priceToman: 0,
              priceLabel: 'رایگان',
              requiresApproval: false,
              staffMemberIds: [] as string[],
              intakeFields: [],
            },
        ),
        ...customPublic.filter(
          (s) => !DEFAULT_EVENT_TYPES.some((e) => e.id === s.id),
        ),
      ]

      return NextResponse.json({
        host: {
          id: DEMO_HOST_ID,
          slug: 'demo',
          name: 'میزبان نمونه',
          title: 'صفحهٔ رزرو اختصاصی',
          bio: 'رزرو آنلاین نوبت در time-table.ir — ساعت‌ها به وقت تهران محاسبه می‌شوند.',
          headerImageUrl: '/assets/presets/consulting.jpg',
          presetThemeId: 'consulting-glass',
          gradientClass: 'from-slate-900 via-blue-950 to-indigo-950',
        },
        branches: [],
        staff: [],
        services,
      })
    }

    // 3. Fallback: lookup real User by id (or DEMO_HOST_ID for legacy compatibility)
    let foundHostId: string | null = rawSlug === DEMO_HOST_ID ? DEMO_HOST_ID : null
    let hostName = 'میزبان'
    const hostTitle = 'متخصص مشاوره'
    const hostBio = 'رزرو آنلاین نوبت در time-table.ir'

    if (await isDatabaseReady()) {
      const foundUser = await prisma.user.findUnique({
        where: { id: rawSlug },
        select: { id: true, name: true },
      })
      if (foundUser) {
        foundHostId = foundUser.id
        hostName = foundUser.name || rawSlug
      }
    } else {
      const memUser = findUserByIdInMemory(rawSlug)
      if (memUser) {
        foundHostId = memUser.id
        hostName = memUser.name || rawSlug
      }
    }

    if (!foundHostId) {
      return NextResponse.json(
        { error: 'صفحهٔ کسب‌وکار یا میزبان مورد نظر یافت نشد.' },
        { status: 404 },
      )
    }

    const hostServices = (await listServicesForHost(foundHostId)).filter(
      (s) => s.isActive,
    )

    const services =
      hostServices.length > 0
        ? hostServices.map((s) => ({
            id: normalizePublicId(s.id),
            title: s.title,
            titleFa: s.titleFa,
            description: s.description,
            durationMinutes: s.duration,
            capacity: s.capacity,
            priceToman: s.priceToman,
            priceLabel: formatTomanLabel(s.priceToman),
            requiresApproval: s.requiresApproval,
            staffMemberIds: [] as string[],
            intakeFields: [],
          }))
        : DEFAULT_EVENT_TYPES.map((e) => ({
            id: e.id,
            title: e.title,
            titleFa: e.titleFa,
            description: '',
            durationMinutes: e.durationMinutes,
            capacity: 1,
            priceToman: 0,
            priceLabel: 'رایگان',
            requiresApproval: false,
            staffMemberIds: [] as string[],
            intakeFields: [],
          }))

    return NextResponse.json({
      host: {
        id: foundHostId,
        slug: rawSlug,
        name: hostName,
        title: hostTitle,
        bio: hostBio,
        headerImageUrl: '/assets/presets/consulting.jpg',
        presetThemeId: 'consulting-glass',
        gradientClass: 'from-slate-900 via-blue-950 to-indigo-950',
      },
      branches: [],
      staff: [],
      services,
    })
  } catch (err) {
    console.error('public-host lookup error:', err)
    return NextResponse.json(
      { error: 'خطا در دریافت اطلاعات میزبان.' },
      { status: 500 },
    )
  }
}
