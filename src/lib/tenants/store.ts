// src/lib/tenants/store.ts
// In-memory multi-tenant store pinned to globalThis so route handlers share
// seeded sample Iranian businesses, branches, staff members, intake fields,
// and user-created records cleanly when PostgreSQL is unavailable.

import { seedAvailabilityInMemory } from '@/lib/availability/store'
import { registerSeededServiceInMemory } from '@/lib/event-types/store'
import type {
  BranchRecord,
  BusinessInvitationRecord,
  BusinessMemberRecord,
  BusinessRecord,
  IntakeFieldRecord,
} from './types'

interface TenantMemoryState {
  seeded: boolean
  businesses: Map<string, BusinessRecord>
  branches: Map<string, BranchRecord>
  members: Map<string, BusinessMemberRecord>
  invitations: Map<string, BusinessInvitationRecord>
  serviceStaff: Map<string, string[]> // serviceId -> memberId[]
  intakeFields: Map<string, IntakeFieldRecord[]> // serviceId -> IntakeFieldRecord[]
}

const globalForTenants = globalThis as unknown as {
  __ttTenantStore?: TenantMemoryState
}

function getState(): TenantMemoryState {
  if (!globalForTenants.__ttTenantStore) {
    globalForTenants.__ttTenantStore = {
      seeded: false,
      businesses: new Map(),
      branches: new Map(),
      members: new Map(),
      invitations: new Map(),
      serviceStaff: new Map(),
      intakeFields: new Map(),
    }
  }
  const state = globalForTenants.__ttTenantStore
  if (!state.invitations) {
    state.invitations = new Map()
  }
  if (!state.seeded) {
    state.seeded = true
    seedSampleBusinesses(state)
  }
  return state
}

function seedWeekHours(
  hostId: string,
  businessId: string,
  branchId: string,
  memberId: string,
  startTime: string,
  endTime: string,
  weekdays: number[] = [0, 1, 2, 3, 4, 5],
): void {
  for (const weekday of weekdays) {
    seedAvailabilityInMemory({
      id: `seed-av-${memberId}-${weekday}`,
      hostId,
      businessId,
      branchId,
      memberId,
      weekday,
      startTime,
      endTime,
      isActive: true,
    })
  }
}

function seedSampleBusinesses(state: TenantMemoryState): void {
  const now = new Date()
  const t = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600 * 1000)

  // 1. Upscale Iranian Barbershop (Multiple stylists serving concurrently)
  const salonId = 'biz-salon-fereshteh'
  state.businesses.set(salonId, {
    id: salonId,
    ownerId: 'seed-owner-salon',
    name: 'استودیو پیرایش و زیبایی فرشته',
    slug: 'barbershop-farsi',
    categoryId: 'salon',
    description:
      'پیرایش تخصصی آقایان، فید مدرن و گریم داماد با حضور هم‌زمان دو استایلیست مجرب در شمال تهران.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'salon-warm',
    logoUrl: null,
    isPublic: true,
    status: 'ACTIVE',
    requiresApprovalDefault: false,
    allowCashPayment: true,
    allowOnlinePayment: true,
    platformFeeRateBps: 100,
    platformFeeExpiresAt: null,
    platformFeeNote: null,
    createdAt: t(4),
    updatedAt: t(4),
  })

  const salonBranchId = 'br-salon-main'
  state.branches.set(salonBranchId, {
    id: salonBranchId,
    businessId: salonId,
    name: 'شعبهٔ فرشته',
    city: 'تهران',
    neighborhood: 'فرشته',
    address: 'تهران، خیابان فرشته، نبش بوسنی، پلاک ۱۴',
    phone: '02122668810',
    isDefault: true,
    isActive: true,
    createdAt: t(4),
  })

  const stylist1 = 'staff-salon-arash'
  const stylist2 = 'staff-salon-kian'
  state.members.set(stylist1, {
    id: stylist1,
    businessId: salonId,
    branchId: salonBranchId,
    userId: 'seed-owner-salon',
    phoneNumber: '+989121112233',
    role: 'OWNER',
    displayName: 'آرش رضایی',
    specialtyTitle: 'مستر استایلیست و هیرکات کلاسیک',
    bio: '۱۲ سال سابقه در پیرایش تخصصی و طراحی فرم چهره',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(4),
  })
  state.members.set(stylist2, {
    id: stylist2,
    businessId: salonId,
    branchId: salonBranchId,
    userId: 'seed-staff-kian',
    phoneNumber: '+989121112234',
    role: 'STAFF',
    displayName: 'کیان مرادی',
    specialtyTitle: 'متخصص فید و استایل ریش',
    bio: 'اجرای دقیق فید، اسکین‌فید و مراقبت پوست',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(4),
  })
  // Co-Admin partner inside Fereshteh salon (tests Multi-Admin governance)
  state.members.set('staff-salon-partner', {
    id: 'staff-salon-partner',
    businessId: salonId,
    branchId: null,
    userId: 'seed-admin-salon-partner',
    phoneNumber: '+989121112235',
    role: 'ADMIN',
    displayName: 'پریسا شاکری',
    specialtyTitle: 'مدیر همکار و شریک تجاری',
    bio: 'همراهی در مدیریت شعبه‌ها، مالی، پرسنل و برنامه‌ریزی نوبت‌ها',
    avatarUrl: null,
    isBookable: false,
    isActive: true,
    createdAt: t(4),
  })

  seedWeekHours('seed-owner-salon', salonId, salonBranchId, stylist1, '09:00', '19:00')
  seedWeekHours('seed-owner-salon', salonId, salonBranchId, stylist2, '10:00', '20:00')

  const svcHaircut = 'svc-salon-haircut'
  const svcBeard = 'svc-salon-beard'
  registerSeededServiceInMemory({
    id: svcHaircut,
    hostId: 'seed-owner-salon',
    businessId: salonId,
    branchId: salonBranchId,
    serviceKind: 'APPOINTMENT',
    title: 'Haircut & Styling',
    titleFa: 'اصلاح و استایل تخصصی مو',
    description: 'مشاوره فرم سر، اصلاح دقیق، شست‌وشو و استایل نهایی',
    duration: 45,
    bufferBeforeMin: 0,
    bufferAfterMin: 15,
    capacity: 1,
    priceToman: 450000,
    requiresApproval: false,
    allowCash: true,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 60,
    createdAt: t(4),
  })
  registerSeededServiceInMemory({
    id: svcBeard,
    hostId: 'seed-owner-salon',
    businessId: salonId,
    branchId: salonBranchId,
    serviceKind: 'APPOINTMENT',
    title: 'Beard & Fade',
    titleFa: 'اصلاح ریش و فید حرفه‌ای',
    description: 'آنکادر ریش با حوله گرم و فید یکدست',
    duration: 30,
    bufferBeforeMin: 0,
    bufferAfterMin: 10,
    capacity: 1,
    priceToman: 280000,
    requiresApproval: false,
    allowCash: true,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 30,
    createdAt: t(4),
  })
  state.serviceStaff.set(svcHaircut, [stylist1, stylist2])
  state.serviceStaff.set(svcBeard, [stylist1, stylist2])

  // 2. Dental Clinic (Multi-Branch & Multi-Doctor)
  const dentalId = 'biz-dental-rad'
  state.businesses.set(dentalId, {
    id: dentalId,
    ownerId: 'seed-owner-dental',
    name: 'کلینیک دندانپزشکی دکتر راد',
    slug: 'dr-rad-dental',
    categoryId: 'dental_medical',
    description:
      'مرکز تخصصی ترمیم، زیبایی، لمینت و ایمپلنت با دو شعبه فعال در سعادت‌آباد و جردن.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'dental-clean',
    logoUrl: null,
    isPublic: true,
    status: 'ACTIVE',
    requiresApprovalDefault: true,
    allowCashPayment: true,
    allowOnlinePayment: true,
    platformFeeRateBps: 100,
    platformFeeExpiresAt: null,
    platformFeeNote: null,
    createdAt: t(8),
    updatedAt: t(8),
  })

  const dentalBranch1 = 'br-dental-saadat'
  const dentalBranch2 = 'br-dental-jordan'
  state.branches.set(dentalBranch1, {
    id: dentalBranch1,
    businessId: dentalId,
    name: 'شعبهٔ سعادت‌آباد',
    city: 'تهران',
    neighborhood: 'سعادت‌آباد',
    address: 'تهران، سعادت‌آباد، بلوار فرهنگ، ساختمان پزشکان پارس، طبقه ۳',
    phone: '02188694400',
    isDefault: true,
    isActive: true,
    createdAt: t(8),
  })
  state.branches.set(dentalBranch2, {
    id: dentalBranch2,
    businessId: dentalId,
    name: 'شعبهٔ جردن',
    city: 'تهران',
    neighborhood: 'جردن',
    address: 'تهران، بلوار ناهید شرقی، پلاک ۲۲',
    phone: '02122051120',
    isDefault: false,
    isActive: true,
    createdAt: t(8),
  })

  const doc1 = 'staff-dental-rad'
  const doc2 = 'staff-dental-sharifi'
  state.members.set(doc1, {
    id: doc1,
    businessId: dentalId,
    branchId: dentalBranch1,
    userId: 'seed-owner-dental',
    phoneNumber: '+989123334455',
    role: 'OWNER',
    displayName: 'دکتر مریم راد',
    specialtyTitle: 'متخصص ترمیمی و زیبایی',
    bio: 'عضو انجمن دندانپزشکان زیبایی با ۱۵ سال سابقه',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(8),
  })
  state.members.set(doc2, {
    id: doc2,
    businessId: dentalId,
    branchId: dentalBranch2,
    userId: 'seed-staff-sharifi',
    phoneNumber: '+989123334456',
    role: 'STAFF',
    displayName: 'دکتر سهراب شریفی',
    specialtyTitle: 'جراح و متخصص ایمپلنت',
    bio: 'ایمپلنت دیجیتال و جراحی‌های تخصصی لثه',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(8),
  })
  // Branch Manager strictly scoped to Saadat-Abad branch
  state.members.set('staff-dental-manager-saadat', {
    id: 'staff-dental-manager-saadat',
    businessId: dentalId,
    branchId: dentalBranch1,
    userId: 'seed-manager-dental-saadat',
    phoneNumber: '+989123334457',
    role: 'BRANCH_MANAGER',
    displayName: 'مهرداد توکلی',
    specialtyTitle: 'مدیر شعبهٔ سعادت‌آباد',
    bio: 'مدیریت برنامهٔ روزانه و هماهنگی پزشکان شعبه سعادت‌آباد',
    avatarUrl: null,
    isBookable: false,
    isActive: true,
    createdAt: t(8),
  })
  // Receptionist / Operator strictly scoped to Saadat-Abad branch
  state.members.set('staff-dental-operator-saadat', {
    id: 'staff-dental-operator-saadat',
    businessId: dentalId,
    branchId: dentalBranch1,
    userId: 'seed-operator-dental-saadat',
    phoneNumber: '+989123334458',
    role: 'OPERATOR',
    displayName: 'یلدا فرهادی',
    specialtyTitle: 'اپراتور پذیرش شعبهٔ سعادت‌آباد',
    bio: 'ثبت نوبت حضوری و تلفنی، تایید مراجعان و پاسخ‌گویی صندوق پیام',
    avatarUrl: null,
    isBookable: false,
    isActive: true,
    createdAt: t(8),
  })

  seedWeekHours('seed-owner-dental', dentalId, dentalBranch1, doc1, '09:00', '17:00')
  seedWeekHours('seed-owner-dental', dentalId, dentalBranch2, doc2, '10:00', '18:00')

  const svcDentalVisit = 'svc-dental-checkup'
  registerSeededServiceInMemory({
    id: svcDentalVisit,
    hostId: 'seed-owner-dental',
    businessId: dentalId,
    branchId: null,
    serviceKind: 'APPOINTMENT',
    title: 'Dental Consultation',
    titleFa: 'معاینه و مشاوره تخصصی دندانپزشکی',
    description: 'بررسی وضعیت دهان و دندان و ارائه طرح درمان کامل',
    duration: 30,
    bufferBeforeMin: 5,
    bufferAfterMin: 10,
    capacity: 1,
    priceToman: 320000,
    requiresApproval: true,
    allowCash: true,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 120,
    createdAt: t(8),
  })
  state.serviceStaff.set(svcDentalVisit, [doc1, doc2])
  state.intakeFields.set(svcDentalVisit, [
    {
      id: 'if-dental-1',
      serviceId: svcDentalVisit,
      key: 'chief_complaint',
      labelFa: 'علت مراجعه یا شرح مشکل دندانی',
      fieldType: 'TEXTAREA',
      options: [],
      isRequired: true,
      sortOrder: 0,
    },
    {
      id: 'if-dental-2',
      serviceId: svcDentalVisit,
      key: 'has_allergy',
      labelFa: 'آیا حساسیت دارویی یا بیماری زمینه‌ای دارید؟',
      fieldType: 'TEXT',
      options: [],
      isRequired: false,
      sortOrder: 1,
    },
  ])

  // 3. Data Infrastructure Consulting Studio (Custom Intake Form + Requires Approval)
  const dataId = 'biz-data-sepahram'
  state.businesses.set(dataId, {
    id: dataId,
    ownerId: 'seed-owner-data',
    name: 'استودیو مشاوره زیرساخت داده سپهرام',
    slug: 'sepahram-data',
    categoryId: 'tech_consulting',
    description:
      'مشاوره معماری سیستم‌های کلان‌داده، جریان‌های بلادرنگ، Apache Spark، Kafka و بهینه‌سازی Lakehouse.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'consulting-glass',
    logoUrl: null,
    isPublic: true,
    status: 'ACTIVE',
    requiresApprovalDefault: true,
    allowCashPayment: false,
    allowOnlinePayment: true,
    platformFeeRateBps: 100,
    platformFeeExpiresAt: null,
    platformFeeNote: null,
    createdAt: t(2),
    updatedAt: t(2),
  })

  const dataBranch = 'br-data-vanak'
  state.branches.set(dataBranch, {
    id: dataBranch,
    businessId: dataId,
    name: 'دفتر مرکزی ونک / جلسه آنلاین',
    city: 'تهران',
    neighborhood: 'ونک',
    address: 'تهران، میدان ونک، برج نگار، طبقه ۷ (یا لینک جلسه آنلاین)',
    phone: '02188204190',
    isDefault: true,
    isActive: true,
    createdAt: t(2),
  })

  const dataConsultant = 'staff-data-banaie'
  state.members.set(dataConsultant, {
    id: dataConsultant,
    businessId: dataId,
    branchId: dataBranch,
    userId: 'seed-owner-data',
    phoneNumber: '+989127778899',
    role: 'OWNER',
    displayName: 'مهندس مجتبی بنائی',
    specialtyTitle: 'معمار سیستم‌های داده و پردازش بلادرنگ',
    bio: 'طراحی و مقیاس‌دهی زیرساخت‌های Big Data، Lakehouse و Rust/Spark',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(2),
  })
  seedWeekHours('seed-owner-data', dataId, dataBranch, dataConsultant, '09:00', '18:00')

  const svcDataArch = 'svc-data-infra-audit'
  registerSeededServiceInMemory({
    id: svcDataArch,
    hostId: 'seed-owner-data',
    businessId: dataId,
    branchId: dataBranch,
    serviceKind: 'APPOINTMENT',
    title: 'Data Infrastructure Architecture Review',
    titleFa: 'مشاوره و بررسی معماری زیرساخت داده',
    description:
      'تحلیل گلوگاه‌های فعلی، انتخاب استک مناسب (Spark / ClickHouse / Kafka) و نقشهٔ راه اجرا. نیاز به تکمیل فرم فنی و تایید مشاور.',
    duration: 60,
    bufferBeforeMin: 10,
    bufferAfterMin: 15,
    capacity: 1,
    priceToman: 1200000,
    requiresApproval: true,
    allowCash: false,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 180,
    createdAt: t(2),
  })
  state.serviceStaff.set(svcDataArch, [dataConsultant])
  state.intakeFields.set(svcDataArch, [
    {
      id: 'if-data-1',
      serviceId: svcDataArch,
      key: 'current_stack',
      labelFa: 'استک فعلی فناوری شما (مثلاً Postgres، Kafka، Spark، Kubernetes)',
      fieldType: 'TEXT',
      options: [],
      isRequired: true,
      sortOrder: 0,
    },
    {
      id: 'if-data-2',
      serviceId: svcDataArch,
      key: 'current_problem',
      labelFa: 'مشکل یا نیاز فعلی خود را به صورت خلاصه توضیح دهید',
      fieldType: 'TEXTAREA',
      options: [],
      isRequired: true,
      sortOrder: 1,
    },
    {
      id: 'if-data-3',
      serviceId: svcDataArch,
      key: 'urgency',
      labelFa: 'سطح فوریت پروژه',
      fieldType: 'SELECT',
      options: ['فوری (این هفته)', 'کوتاه‌مدت (یک‌ماهه)', 'برنامه‌ریزی میان‌مدت'],
      isRequired: true,
      sortOrder: 2,
    },
  ])

  // 4. Fitness / Pilates Club (Group class capacity + Isfahan city for location filtering)
  const gymId = 'biz-gym-oxygen'
  state.businesses.set(gymId, {
    id: gymId,
    ownerId: 'seed-owner-gym',
    name: 'باشگاه تندرستی و پیلاتس اکسیژن',
    slug: 'oxygen-pilates-club',
    categoryId: 'fitness_club',
    description:
      'کلاس‌های گروهی پیلاتس، کراس‌فیت و تمرین خصوصی با مربیان رسمی در اصفهان.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'fitness-skylight',
    logoUrl: null,
    isPublic: true,
    status: 'ACTIVE',
    requiresApprovalDefault: false,
    allowCashPayment: true,
    allowOnlinePayment: true,
    platformFeeRateBps: 100,
    platformFeeExpiresAt: null,
    platformFeeNote: null,
    createdAt: t(12),
    updatedAt: t(12),
  })

  const gymBranch = 'br-gym-mardavij'
  state.branches.set(gymBranch, {
    id: gymBranch,
    businessId: gymId,
    name: 'شعبهٔ مرداویج اصفهان',
    city: 'اصفهان',
    neighborhood: 'مرداویج',
    address: 'اصفهان، خیابان آزادی (مرداویج)، مجموعه ورزشی اکسیژن',
    phone: '03136682040',
    isDefault: true,
    isActive: true,
    createdAt: t(12),
  })

  const coach1 = 'staff-gym-sara'
  state.members.set(coach1, {
    id: coach1,
    businessId: gymId,
    branchId: gymBranch,
    userId: 'seed-owner-gym',
    phoneNumber: '+989131115500',
    role: 'OWNER',
    displayName: 'مربی سارا نوری',
    specialtyTitle: 'مربی ارشد پیلاتس و آمادگی جسمانی',
    bio: 'دورهٔ تخصصی تمرینات اصلاحی و کلاس‌های نیمه‌خصوصی',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(12),
  })
  seedWeekHours('seed-owner-gym', gymId, gymBranch, coach1, '08:00', '20:00')

  const svcGymClass = 'svc-gym-pilates'
  registerSeededServiceInMemory({
    id: svcGymClass,
    hostId: 'seed-owner-gym',
    businessId: gymId,
    branchId: gymBranch,
    serviceKind: 'GROUP_CLASS',
    title: 'Group Pilates Session',
    titleFa: 'جلسه گروهی پیلاتس (ظرفیت ۸ نفر)',
    description: 'تمرین گروهی کنترل‌شده با تجهیزات استاندارد',
    duration: 60,
    bufferBeforeMin: 0,
    bufferAfterMin: 15,
    capacity: 8,
    priceToman: 220000,
    requiresApproval: false,
    allowCash: true,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 60,
    createdAt: t(12),
  })
  state.serviceStaff.set(svcGymClass, [coach1])

  // 5. Private Business (MUST NOT appear in Marketplace Search / Newest list)
  const privId = 'biz-private-exec'
  state.businesses.set(privId, {
    id: privId,
    ownerId: 'seed-owner-private',
    name: 'مشاوره خصوصی هیئت‌مدیره (دعوت‌نامه‌ای)',
    slug: 'private-exec-coaching',
    categoryId: 'education',
    description: 'صفحهٔ خصوصی رزرو — فقط از طریق لینک مستقیم در دسترس است.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'slate-minimal',
    logoUrl: null,
    isPublic: false,
    status: 'ACTIVE',
    requiresApprovalDefault: true,
    allowCashPayment: false,
    allowOnlinePayment: true,
    platformFeeRateBps: 100,
    platformFeeExpiresAt: null,
    platformFeeNote: null,
    createdAt: t(1),
    updatedAt: t(1),
  })
  const privBranch = 'br-private-main'
  state.branches.set(privBranch, {
    id: privBranch,
    businessId: privId,
    name: 'دفتر خصوصی',
    city: 'شیراز',
    neighborhood: 'معالی‌آباد',
    address: 'شیراز، معالی‌آباد',
    phone: '07136340000',
    isDefault: true,
    isActive: true,
    createdAt: t(1),
  })
  const privMember = 'staff-private-1'
  state.members.set(privMember, {
    id: privMember,
    businessId: privId,
    branchId: privBranch,
    userId: 'seed-owner-private',
    phoneNumber: '+989171002030',
    role: 'OWNER',
    displayName: 'دکتر کاوه پارسا',
    specialtyTitle: 'مشاور استراتژیک سازمان',
    bio: 'مشاوره ویژهٔ مدیران ارشد',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(1),
  })
  seedWeekHours('seed-owner-private', privId, privBranch, privMember, '10:00', '16:00')
  const svcPriv = 'svc-private-session'
  registerSeededServiceInMemory({
    id: svcPriv,
    hostId: 'seed-owner-private',
    businessId: privId,
    branchId: privBranch,
    serviceKind: 'APPOINTMENT',
    title: 'Executive Session',
    titleFa: 'جلسه خصوصی کوچینگ مدیران',
    description: 'دسترسی اختصاصی با لینک مستقیم',
    duration: 45,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    capacity: 1,
    priceToman: 900000,
    requiresApproval: true,
    allowCash: false,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 60,
    createdAt: t(1),
  })
  state.serviceStaff.set(svcPriv, [privMember])

  // 6. Second business owned by seed-owner-salon (Multi-Business Workspace Switching)
  const salon2Id = 'biz-salon-niavaran'
  state.businesses.set(salon2Id, {
    id: salon2Id,
    ownerId: 'seed-owner-salon',
    name: 'آکادمی استایل نیاوران',
    slug: 'niavaran-style-lab',
    categoryId: 'salon',
    description:
      'کسب‌وکار دوم آرش رضایی جهت تست جابه‌جایی سریع میان چند کسب‌وکار با داشبورد یکپارچه.',
    headerType: 'PRESET',
    headerImageUrl: null,
    presetThemeId: 'slate-minimal',
    logoUrl: null,
    isPublic: true,
    status: 'ACTIVE',
    requiresApprovalDefault: false,
    allowCashPayment: true,
    allowOnlinePayment: true,
    platformFeeRateBps: 0,
    platformFeeExpiresAt: null,
    platformFeeNote: 'طرح معافیت تست چند کسب‌وکاری',
    createdAt: t(1),
    updatedAt: t(1),
  })
  const salon2Branch = 'br-salon2-main'
  state.branches.set(salon2Branch, {
    id: salon2Branch,
    businessId: salon2Id,
    name: 'شعبهٔ نیاوران',
    city: 'تهران',
    neighborhood: 'نیاوران',
    address: 'تهران، نیاوران، مجتمع جم‌سنتر، طبقه ۲',
    phone: '02126119900',
    isDefault: true,
    isActive: true,
    createdAt: t(1),
  })
  const salon2Owner = 'staff-salon2-arash'
  state.members.set(salon2Owner, {
    id: salon2Owner,
    businessId: salon2Id,
    branchId: salon2Branch,
    userId: 'seed-owner-salon',
    phoneNumber: '+989121112233',
    role: 'OWNER',
    displayName: 'آرش رضایی',
    specialtyTitle: 'موسس و مدیر آکادمی',
    bio: 'مدیریت هم‌زمان فرشته و نیاوران از یک حساب کاربری',
    avatarUrl: null,
    isBookable: true,
    isActive: true,
    createdAt: t(1),
  })
  seedWeekHours('seed-owner-salon', salon2Id, salon2Branch, salon2Owner, '10:00', '19:00')
  const svcSalon2 = 'svc-salon2-groom'
  registerSeededServiceInMemory({
    id: svcSalon2,
    hostId: 'seed-owner-salon',
    businessId: salon2Id,
    branchId: salon2Branch,
    serviceKind: 'APPOINTMENT',
    title: 'Signature Grooming',
    titleFa: 'پکیج گریم و استایل ویژه نیاوران',
    description: 'خدمات اختصاصی اصلاح و مراقبت چهره در آکادمی نیاوران',
    duration: 60,
    bufferBeforeMin: 0,
    bufferAfterMin: 15,
    capacity: 1,
    priceToman: 650000,
    requiresApproval: false,
    allowCash: true,
    allowOnline: true,
    isActive: true,
    bookingMinLead: 60,
    createdAt: t(1),
  })
  state.serviceStaff.set(svcSalon2, [salon2Owner])
}

export function getTenantMemState(): TenantMemoryState {
  return getState()
}
