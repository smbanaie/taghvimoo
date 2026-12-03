// tests/e2e/p4-sqlite-audit-monthly.spec.ts
// End-to-end verification for:
// 1) Dual-DB setup (SQLite test DB via prisma/schema.test.prisma + PG18 Prod Docker Compose + DATABASE-DESIGN.md)
// 2) Full Business Admin Audit Log (BusinessAuditLog, private note redaction, RBAC, beside Inbox in UI)
// 3) Comprehensive Monthly Management Reports (Business Owner & Super Admin, CSV export, UI)
import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'
import {
  calculatePlatformFeeBreakdown,
  calculatePricingBreakdown,
  resolveEffectivePlatformFeeBps,
} from '../../src/lib/ledger/fee'

const preinstalledHeadless =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
if (fs.existsSync(preinstalledHeadless)) {
  test.use({ video: 'off', launchOptions: { executablePath: preinstalledHeadless } })
}

test.describe('Phase P4 — Dual DB (SQLite/PG18), Business Audit Logs & Monthly Management Reports', () => {
  test('SQLite test database executes real transactional CRUD, 1% ledger, and BusinessAuditLog relations + PG18 Compose & DATABASE-DESIGN.md checks', async () => {
    const rootDir = process.cwd()

    // Verify Postgres 18 production schema vs SQLite test schema
    const pgSchema = fs.readFileSync(path.join(rootDir, 'prisma', 'schema.prisma'), 'utf8')
    const sqliteSchema = fs.readFileSync(path.join(rootDir, 'prisma', 'schema.test.prisma'), 'utf8')
    expect(pgSchema).toContain('provider = "postgresql"')
    expect(pgSchema).toContain('model BusinessAuditLog')
    expect(sqliteSchema).toContain('provider = "sqlite"')
    expect(sqliteSchema).toContain('model BusinessAuditLog')

    // Verify PostgreSQL 18 production Docker Compose + migration service
    const prodCompose = fs.readFileSync(path.join(rootDir, 'docker-compose.prod.yml'), 'utf8')
    expect(prodCompose).toContain('postgres:18-alpine')
    expect(prodCompose).toContain('migrate:')
    expect(prodCompose).toContain('prisma", "migrate", "deploy"')

    // Verify DATABASE-DESIGN.md and AGENTS.md sync mandate
    const dbDoc = fs.readFileSync(path.join(rootDir, 'DATABASE-DESIGN.md'), 'utf8')
    const agentsDoc = fs.readFileSync(path.join(rootDir, 'AGENTS.md'), 'utf8')
    expect(dbDoc).toContain('BusinessAuditLog')
    expect(dbDoc).toContain('PostgreSQL 18')
    expect(dbDoc).toContain('SQLite')
    expect(agentsDoc).toContain('DATABASE-DESIGN.md')

    // Connect to generated SQLite Prisma client (`node_modules/.prisma/test-client`)
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaClient: SqlitePrismaClient } = require(
      path.join(rootDir, 'node_modules', '.prisma', 'test-client'),
    )
    const testDbPath = path.join(rootDir, 'prisma', 'test.db')
    expect(fs.existsSync(testDbPath)).toBe(true)

    const sqlite = new SqlitePrismaClient({
      datasources: { db: { url: `file:${testDbPath}` } },
    })

    const suffix = `${Date.now()}-${Math.floor(Math.random() * 1000)}`
    const userId = `sq-user-${suffix}`
    const bizId = `sq-biz-${suffix}`
    const branchId = `sq-br-${suffix}`
    const memberId = `sq-mem-${suffix}`
    const svcId = `sq-svc-${suffix}`
    const bookingId = `sq-bk-${suffix}`

    try {
      await sqlite.$transaction(async (tx: typeof sqlite) => {
        await tx.user.create({
          data: {
            id: userId,
            phoneNumber: `+98912${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            name: 'کاربر تست SQLite',
            phoneVerified: true,
          },
        })

        await tx.business.create({
          data: {
            id: bizId,
            ownerId: userId,
            slug: `sqlite-test-${suffix}`,
            name: 'کلینیک تست SQLite',
            categoryId: 'clinic',
            isPublic: false,
            status: 'ACTIVE',
            platformFeeRateBps: 0,
            platformFeeExpiresAt: new Date('2031-12-01T00:00:00.000Z'),
            platformFeeNote: 'طرح تست ۵۰ کسب‌وکار اول',
          },
        })

        await tx.branch.create({
          data: {
            id: branchId,
            businessId: bizId,
            name: 'شعبه مرکزی تست',
            city: 'تهران',
            isDefault: true,
          },
        })

        await tx.businessMember.create({
          data: {
            id: memberId,
            businessId: bizId,
            branchId,
            userId,
            displayName: 'دکتر تست',
            role: 'OWNER',
          },
        })

        await tx.eventType.create({
          data: {
            id: svcId,
            userId,
            businessId: bizId,
            branchId,
            title: 'SQLite Checkup',
            titleFa: 'ویزیت تست SQLite',
            duration: 30,
            priceToman: 500000,
          },
        })

        await tx.booking.create({
          data: {
            id: bookingId,
            eventTypeId: svcId,
            userId,
            businessId: bizId,
            branchId,
            staffMemberId: memberId,
            attendeeName: 'بیمار تست',
            attendeePhone: '+989121119988',
            startTime: new Date('2027-06-15T06:30:00.000Z'),
            endTime: new Date('2027-06-15T07:00:00.000Z'),
            status: 'confirmed',
            paymentMethod: 'ONLINE',
            paymentStatus: 'PAID',
            grossAmountToman: 500000,
            discountAmountToman: 0,
            netAmountToman: 500000,
            basePlatformFeeToman: 5000,
            platformFeeDiscountToman: 5000,
            platformFeeToman: 0,
          },
        })

        await tx.ledgerEntry.create({
          data: {
            businessId: bizId,
            entryType: 'MERCHANT_CREDIT',
            amountToman: 500000,
            balanceAfterToman: 500000,
          },
        })

        await tx.businessAuditLog.create({
          data: {
            businessId: bizId,
            actorUserId: userId,
            actorName: 'دکتر تست',
            actorRole: 'OWNER',
            action: 'SERVICE_CREATED',
            entityType: 'SERVICE',
            entityId: svcId,
            summaryFa: 'ایجاد خدمت ویزیت تست SQLite',
            metadataJson: JSON.stringify({ priceToman: 500000 }),
          },
        })
      })

      const fetched = await sqlite.business.findUnique({
        where: { id: bizId },
        include: {
          branches: true,
          auditLogs: true,
          ledgerEntries: true,
          bookings: true,
        },
      })

      expect(fetched).toBeTruthy()
      expect(fetched.platformFeeRateBps).toBe(0)
      expect(fetched.platformFeeNote).toBe('طرح تست ۵۰ کسب‌وکار اول')
      expect(fetched.branches).toHaveLength(1)
      expect(fetched.auditLogs).toHaveLength(1)
      expect(fetched.auditLogs[0].action).toBe('SERVICE_CREATED')
      expect(fetched.bookings[0].basePlatformFeeToman).toBe(5000)
      expect(fetched.bookings[0].platformFeeDiscountToman).toBe(5000)
      expect(fetched.bookings[0].platformFeeToman).toBe(0)
      expect(fetched.ledgerEntries[0].amountToman).toBe(500000)
    } finally {
      // Clean up temporary test records
      await sqlite.$transaction([
        sqlite.ledgerEntry.deleteMany({ where: { businessId: bizId } }),
        sqlite.businessAuditLog.deleteMany({ where: { businessId: bizId } }),
        sqlite.booking.deleteMany({ where: { id: bookingId } }),
        sqlite.eventType.deleteMany({ where: { id: svcId } }),
        sqlite.businessMember.deleteMany({ where: { id: memberId } }),
        sqlite.branch.deleteMany({ where: { id: branchId } }),
        sqlite.business.deleteMany({ where: { id: bizId } }),
        sqlite.user.deleteMany({ where: { id: userId } }),
      ])
      await sqlite.$disconnect()
    }
  })

  test('Records Business Admin Audit Logs with RBAC & private note redaction, placed beside Inbox, and computes Monthly Management Reports', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('p4own')
    const outsiderPhone = uniquePhone('p4out')

    await signInViaApi(page, ownerPhone)

    const slug = `p4-audit-${Date.now().toString().slice(-6)}`
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'مرکز مشاوره آتیه پلاس',
        slug,
        categoryId: 'tech_consulting',
        city: 'تهران',
        isPublic: false,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches, staff } = await bizRes.json()

    // Add availability
    await page.request.post('/api/availability', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        memberId: staff.id,
        weekday: 2, // Monday (2027-06-14)
        startTime: '09:00',
        endTime: '18:00',
      },
    })

    // Add second branch
    const brRes = await page.request.post(`/api/v1/businesses/${business.id}/branches`, {
      data: { name: 'شعبه شمال تهران', city: 'تهران', address: 'ولیعصر' },
    })
    expect(brRes.ok()).toBe(true)

    // Add service
    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        title: 'Strategy Session',
        titleFa: 'جلسه مشاوره استراتژی',
        duration: 30,
        priceToman: 400000,
      },
    })
    expect(svcRes.ok()).toBe(true)
    const { service } = await svcRes.json()

    // Add coupon
    const couponRes = await page.request.post('/api/v1/coupons', {
      data: {
        businessId: business.id,
        code: `ATIEH${Date.now().toString().slice(-4)}`,
        discountType: 'PERCENT',
        discountValue: 10,
      },
    })
    expect(couponRes.ok()).toBe(true)

    // Create 2 bookings (one confirmed, one cancelled) for monthly report metrics
    const b1Res = await page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'حسین رضایی',
        attendeePhone: '۰۹۱۲۴۴۴۵۵۶۶',
        startTime: '2026-12-07T06:30:00.000Z',
        paymentMethod: 'CASH',
      },
    })
    expect(b1Res.ok()).toBe(true)
    const b1 = await b1Res.json()

    const b2Res = await page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'زهرا محمدی',
        attendeePhone: '۰۹۱۲۷۷۷۸۸۹۹',
        startTime: '2026-12-07T07:30:00.000Z',
        paymentMethod: 'CASH',
      },
    })
    expect(b2Res.ok()).toBe(true)
    const b2 = await b2Res.json()

    // Cancel booking #2 (recorded in BusinessAuditLog & monthly cancellation metrics)
    const cancelRes = await page.request.patch(`/api/bookings/${b2.booking.id}`, {
      data: { action: 'cancel', reason: 'درخواست مشتری' },
    })
    expect(cancelRes.ok()).toBe(true)

    const clientsRes = await page.request.get(`/api/v1/clients?businessId=${business.id}`)
    expect(clientsRes.ok()).toBe(true)
    const { clients } = await clientsRes.json()
    expect(clients.length).toBeGreaterThanOrEqual(1)

    // Create private AUTHOR_ONLY note (without passing visibility explicitly -> defaults AUTHOR_ONLY)
    const secretTitle = 'SECRET_CONFIDENTIAL_NOTE_TITLE_991'
    const noteRes = await page.request.post('/api/v1/notes', {
      data: {
        businessId: business.id,
        clientKey: clients[0].key,
        bookingId: b1.booking.id,
        title: secretTitle,
        content: 'محتوای کاملا محرمانه مشاور',
      },
    })
    expect(noteRes.status()).toBe(201)

    // Verify all actions recorded in BusinessAuditLog and private note title is redacted
    const auditRes = await page.request.get(`/api/v1/audit-logs?businessId=${business.id}`)
    expect(auditRes.ok()).toBe(true)
    const auditJson = await auditRes.json()
    const actions = new Set(auditJson.logs.map((l: { action: string }) => l.action))
    expect(actions.has('BUSINESS_CREATED')).toBe(true)
    expect(actions.has('AVAILABILITY_UPDATED')).toBe(true)
    expect(actions.has('BRANCH_CREATED')).toBe(true)
    expect(actions.has('SERVICE_CREATED')).toBe(true)
    expect(actions.has('COUPON_CREATED')).toBe(true)
    expect(actions.has('BOOKING_CANCELLED')).toBe(true)
    expect(actions.has('NOTE_CREATED')).toBe(true)

    const serializedAudit = JSON.stringify(auditJson.logs)
    expect(serializedAudit).not.toContain(secretTitle)

    // Verify Business Monthly Management Report JSON & CSV export
    const monthlyRes = await page.request.get(
      `/api/v1/reports/monthly?businessId=${business.id}&months=6`,
    )
    expect(monthlyRes.ok()).toBe(true)
    const monthlyJson = await monthlyRes.json()
    expect(Array.isArray(monthlyJson.months)).toBe(true)
    expect(monthlyJson.months.length).toBeGreaterThanOrEqual(6)
    expect(monthlyJson.totals.totalBookings).toBeGreaterThanOrEqual(2)
    expect(monthlyJson.totals.cancelledOrRejectedCount).toBeGreaterThanOrEqual(1)
    expect(monthlyJson.totals.newCustomersCount).toBeGreaterThanOrEqual(2)
    expect(monthlyJson.totals.cancellationRatePct).toBeGreaterThan(0)
    expect(monthlyJson.totals.netRevenueToman).toBeGreaterThanOrEqual(400000)
    expect(monthlyJson.totals.platformFee1PctToman).toBeGreaterThanOrEqual(4000)

    const csvRes = await page.request.get(
      `/api/v1/reports/monthly?businessId=${business.id}&months=6&format=csv`,
    )
    expect(csvRes.ok()).toBe(true)
    const csvText = await csvRes.text()
    expect(csvText.charCodeAt(0)).toBe(0xfeff)
    expect(csvText).toContain('مشتریان جدید (ثبت‌نام)')
    expect(csvText).toContain('نرخ لغو (٪)')

    // Verify Inbox -> Audit Logs placement and Audit Logs UI table
    await page.goto('/dashboard/inbox')
    const inboxToAuditLink = page.locator('[data-testid="inbox-to-audit-logs"]')
    await expect(inboxToAuditLink).toBeVisible()
    await inboxToAuditLink.click()
    await expect(page).toHaveURL(/\/dashboard\/audit-logs/)
    await expect(page.locator('[data-testid="audit-log-table-body"]')).toContainText(
      'ایجاد کسب‌وکار',
    )

    // Verify sidebar places Audit Logs right beside Inbox
    const sidebarHrefs = await page
      .locator('aside nav a')
      .evaluateAll((els) => els.map((e) => e.getAttribute('href')))
    const inboxIdx = sidebarHrefs.indexOf('/dashboard/inbox')
    const auditIdx = sidebarHrefs.indexOf('/dashboard/audit-logs')
    expect(inboxIdx).toBeGreaterThanOrEqual(0)
    expect(auditIdx).toBe(inboxIdx + 1)

    // Verify Business Monthly Reports UI section
    await page.goto('/dashboard/reports')
    await expect(page.locator('[data-testid="business-monthly-report-section"]')).toBeVisible()
    await expect(page.locator('[data-testid="export-monthly-csv-link"]')).toBeVisible()

    // Outsider RBAC check: non-member gets 403 on audit logs, business monthly reports, and admin monthly reports
    const outsiderCtx = await browser.newContext()
    const outsiderPage = await outsiderCtx.newPage()
    try {
      await signInViaApi(outsiderPage, outsiderPhone)
      const forbiddenAudit = await outsiderPage.request.get(
        `/api/v1/audit-logs?businessId=${business.id}`,
      )
      expect(forbiddenAudit.status()).toBe(403)

      const forbiddenBizReport = await outsiderPage.request.get(
        `/api/v1/reports/monthly?businessId=${business.id}`,
      )
      expect(forbiddenBizReport.status()).toBe(403)

      const forbiddenAdminReport = await outsiderPage.request.get(
        '/api/v1/admin/reports/monthly?months=6',
      )
      expect(forbiddenAdminReport.status()).toBe(403)
    } finally {
      await outsiderCtx.close()
    }

    // Super Admin Monthly Management Report JSON, CSV, and UI
    const adminCtx = await browser.newContext()
    const adminPage = await adminCtx.newPage()
    try {
      await signInViaApi(adminPage, '۰۹۱۲۰۰۰۰۰۰۰')
      const adminReportRes = await adminPage.request.get(
        '/api/v1/admin/reports/monthly?months=6',
      )
      expect(adminReportRes.ok()).toBe(true)
      const adminReport = await adminReportRes.json()
      expect(adminReport.totals.totalRegisteredBusinesses).toBeGreaterThanOrEqual(1)
      expect(adminReport.totals.totalRegisteredUsers).toBeGreaterThanOrEqual(1)

      const adminCsvRes = await adminPage.request.get(
        '/api/v1/admin/reports/monthly?months=6&format=csv',
      )
      expect(adminCsvRes.ok()).toBe(true)
      const adminCsv = await adminCsvRes.text()
      expect(adminCsv.charCodeAt(0)).toBe(0xfeff)
      expect(adminCsv).toContain('ثبت‌نام کسب‌وکارهای جدید')

      await adminPage.goto('/admin')
      await expect(adminPage.locator('[data-testid="admin-monthly-report-section"]')).toBeVisible()
      await expect(adminPage.locator('[data-testid="admin-export-monthly-csv"]')).toBeVisible()
    } finally {
      await adminCtx.close()
    }
  })

  test('Public business storefront keeps hero bio strictly inside banner scrim and shows staff preview & copy link', async ({
    page,
  }) => {
    await page.goto('/barbershop-farsi')
    const banner = page.locator('[data-testid="business-header-banner"]')
    await expect(banner).toBeVisible()
    await expect(banner).toContainText('استودیو پیرایش و زیبایی فرشته')

    const bio = banner.locator('p').last()
    await expect(bio).toBeVisible()
    const [bannerBox, bioBox] = await Promise.all([banner.boundingBox(), bio.boundingBox()])
    expect(bannerBox).toBeTruthy()
    expect(bioBox).toBeTruthy()
    expect(bioBox!.y + bioBox!.height).toBeLessThanOrEqual(
      bannerBox!.y + bannerBox!.height + 2,
    )

    await expect(page.locator('[data-testid="copy-business-link-btn"]')).toBeVisible()
    await expect(page.locator('[data-testid="event-item-title"]').first()).toBeVisible()
  })

  test('Clicking نوبت‌های من from /barbershop-farsi opens Customer Bookings (/account) instead of دکتر احمد احمدی, supports reschedule & self-cancel with RBAC, and unknown slugs return 404', async ({
    page,
    browser,
  }) => {
    // 1. Unauthenticated /account shows customer login prompt (NOT دکتر احمد احمدی)
    await page.goto('/account')
    await expect(page.locator('[data-testid="account-auth-required"]')).toBeVisible()
    await expect(page.locator('[data-testid="account-login-cta"]')).toHaveAttribute(
      'href',
      '/auth?next=/account',
    )
    await expect(page.locator('body')).not.toContainText('دکتر احمد احمدی')

    // 2. Unknown slug renders 404 message instead of fake دکتر احمد احمدی fallback
    await page.goto('/nonexistent-slug-check-404')
    await expect(page.locator('body')).toContainText('صفحهٔ کسب‌وکار یا میزبان مورد نظر یافت نشد.')
    await expect(page.locator('body')).not.toContainText('دکتر احمد احمدی')

    // 3. Signed-in customer books on /barbershop-farsi, clicks نوبت‌های من, reschedules & self-cancels
    const customerPhone = uniquePhone('p4cust')
    const customerNationalPhone = customerPhone.replace(/^\+98/, '0')
    await signInViaApi(page, customerPhone)

    await page.goto('/barbershop-farsi')
    await page.click('[data-testid="event-svc-salon-haircut"]')
    await page.fill('[data-testid="jalali-date-input"]', '2027-02-13')
    const firstSlot = page.locator('[data-testid="slot-option"]').first()
    await expect(firstSlot).toBeVisible()
    await firstSlot.click()

    await page.click('[data-testid="continue-to-attendee"]')
    await page.fill('[data-testid="attendee-name-input"]', 'مشتری تست آرایشگاه')
    await page.fill('[data-testid="attendee-phone-input"]', customerNationalPhone)
    await page.click('[data-testid="confirm-booking-btn"]')
    await expect(page.locator('[data-testid="confirm-title"]')).toHaveText(
      'رزرو با موفقیت انجام شد',
    )

    // Navigate via header link "نوبت‌های من" from /barbershop-farsi
    await page.locator('header a[href="/account"]').click()
    await expect(page).toHaveURL(/\/account$/)
    await expect(page.locator('[data-testid="account-bookings-page"]')).toBeVisible()
    await expect(page.locator('body')).not.toContainText('دکتر احمد احمدی')

    const firstBookingCard = page.locator('[data-testid^="account-booking-card-"]').first()
    await expect(firstBookingCard).toBeVisible()
    await expect(firstBookingCard).toContainText('استودیو پیرایش و زیبایی فرشته')

    const bookingTestId = await firstBookingCard.getAttribute('data-testid')
    expect(bookingTestId).toBeTruthy()
    const bookingId = bookingTestId!.replace('account-booking-card-', '')

    // Customer CANNOT approve their own booking (server rejects with 404)
    const illegalApprove = await page.request.patch(`/api/bookings/${bookingId}`, {
      data: { action: 'approve' },
    })
    expect(illegalApprove.status()).toBe(404)

    // Customer submits inline reschedule request
    await page.click(`[data-testid="account-reschedule-btn-${bookingId}"]`)
    await expect(page.locator(`[data-testid="account-reschedule-form-${bookingId}"]`)).toBeVisible()
    await page.fill(`[data-testid="account-reschedule-time-${bookingId}"]`, '12:30')
    await page.fill(`[data-testid="account-reschedule-reason-${bookingId}"]`, 'تغییر برنامه شخصی')
    await page.click(`[data-testid="account-reschedule-submit-${bookingId}"]`)
    await expect(page.locator('[data-testid="account-action-notice"]')).toContainText(
      'درخواست تغییر زمان نوبت برای کسب‌وکار ارسال شد.',
    )

    // Customer cancels own booking inline (no window.confirm)
    await page.click(`[data-testid="account-cancel-btn-${bookingId}"]`)
    await expect(page.locator(`[data-testid="account-cancel-confirm-box-${bookingId}"]`)).toBeVisible()
    await page.click(`[data-testid="account-confirm-cancel-${bookingId}"]`)
    await expect(page.locator('[data-testid="account-action-notice"]')).toContainText(
      'نوبت شما با موفقیت لغو شد.',
    )
    await expect(page.locator(`[data-testid="account-booking-status-${bookingId}"]`)).toContainText(
      'لغوشده',
    )

    // Another customer cannot see this user's booking via /api/v1/account/bookings
    const otherCtx = await browser.newContext()
    const otherPage = await otherCtx.newPage()
    try {
      await signInViaApi(otherPage, uniquePhone('p4other'))
      const otherBookingsRes = await otherPage.request.get('/api/v1/account/bookings')
      expect(otherBookingsRes.ok()).toBe(true)
      const otherData = await otherBookingsRes.json()
      const ids = (otherData.bookings || []).map((b: { id: string }) => b.id)
      expect(ids).not.toContain(bookingId)
    } finally {
      await otherCtx.close()
    }
  })

  test('Super Admin can waive (0%) or reduce (0.5%) platform fee per business with 1–5 year expiry, apply bulk 50-business campaign, and reflect base fee + discount + net fee in ledger & reports', async ({
    page,
    browser,
  }) => {
    // 1. Unit checks on domain fee math & expiry auto-reversion
    const standard = calculatePricingBreakdown({ grossAmountToman: 400000 })
    expect(standard.basePlatformFeeToman).toBe(4000)
    expect(standard.platformFeeDiscountToman).toBe(0)
    expect(standard.platformFeeToman).toBe(4000)
    expect(standard.merchantNetToman).toBe(396000)

    const waived = calculatePricingBreakdown({
      grossAmountToman: 400000,
      feePolicy: {
        platformFeeRateBps: 0,
        platformFeeExpiresAt: new Date(Date.now() + 5 * 365 * 86400 * 1000),
      },
    })
    expect(waived.effectiveFeeBps).toBe(0)
    expect(waived.basePlatformFeeToman).toBe(4000)
    expect(waived.platformFeeDiscountToman).toBe(4000)
    expect(waived.platformFeeToman).toBe(0)
    expect(waived.merchantNetToman).toBe(400000)

    const halfFee = calculatePlatformFeeBreakdown(400000, {
      platformFeeRateBps: 50,
      platformFeeExpiresAt: new Date(Date.now() + 365 * 86400 * 1000),
    })
    expect(halfFee.effectiveFeeBps).toBe(50)
    expect(halfFee.basePlatformFeeToman).toBe(4000)
    expect(halfFee.platformFeeDiscountToman).toBe(2000)
    expect(halfFee.platformFeeToman).toBe(2000)

    const expiredPolicy = {
      platformFeeRateBps: 0,
      platformFeeExpiresAt: new Date(Date.now() - 86400 * 1000),
    }
    expect(resolveEffectivePlatformFeeBps(expiredPolicy)).toBe(100)
    const afterExpiry = calculatePlatformFeeBreakdown(400000, expiredPolicy)
    expect(afterExpiry.basePlatformFeeToman).toBe(4000)
    expect(afterExpiry.platformFeeDiscountToman).toBe(0)
    expect(afterExpiry.platformFeeToman).toBe(4000)

    // 2. Owner signs in and creates two businesses (Biz A: 0% 5yr waiver, Biz B: 0.5% 1yr reduced fee)
    const ownerPhone = uniquePhone('p4feeown')
    await signInViaApi(page, ownerPhone)

    const createBiz = async (name: string, slug: string) => {
      const res = await page.request.post('/api/v1/businesses', {
        data: {
          name,
          slug,
          categoryId: 'clinic',
          city: 'تهران',
          isPublic: false,
          allowCashPayment: true,
          allowOnlinePayment: true,
        },
      })
      expect(res.ok()).toBe(true)
      const data = await res.json()
      const svcRes = await page.request.post('/api/v1/services', {
        data: {
          businessId: data.business.id,
          branchId: data.branches[0].id,
          title: 'Consult 400k',
          titleFa: `مشاوره ${name}`,
          duration: 30,
          priceToman: 400000,
        },
      })
      expect(svcRes.ok()).toBe(true)
      const svcData = await svcRes.json()
      return { business: data.business, service: svcData.service }
    }

    const ts = Date.now().toString().slice(-6)
    const bizA = await createBiz('کلینیک معاف از کارمزد', `fee-free-${ts}`)
    const bizB = await createBiz('کلینیک تخفیف نیم‌درصد', `fee-half-${ts}`)

    // 3. RBAC: Regular owner CANNOT change platform fee rate via /api/v1/admin/businesses
    const forbiddenPatch = await page.request.patch('/api/v1/admin/businesses', {
      data: {
        businessId: bizA.business.id,
        platformFeePercent: 0,
        durationPreset: '5_YEARS',
      },
    })
    expect(forbiddenPatch.status()).toBe(403)

    const forbiddenPost = await page.request.post('/api/v1/admin/businesses', {
      data: { limit: 50, platformFeePercent: 0, durationPreset: '5_YEARS' },
    })
    expect(forbiddenPost.status()).toBe(403)

    // 4. Super Admin configures 0% (5 years) on Biz A and 0.5% (1 year) on Biz B via /admin UI
    const adminCtx = await browser.newContext()
    const adminPage = await adminCtx.newPage()
    try {
      await signInViaApi(adminPage, '۰۹۱۲۰۰۰۰۰۰۰')
      await adminPage.goto('/admin')

      await adminPage.click(`[data-testid="admin-edit-fee-${bizA.business.id}"]`)
      await adminPage.fill(`[data-testid="admin-fee-rate-input-${bizA.business.id}"]`, '0')
      await adminPage.selectOption(
        `[data-testid="admin-fee-duration-${bizA.business.id}"]`,
        '5_YEARS',
      )
      await adminPage.fill(
        `[data-testid="admin-fee-note-${bizA.business.id}"]`,
        'معافیت ۵ ساله ۵۰ کسب‌وکار اول',
      )
      await adminPage.click(`[data-testid="admin-save-fee-${bizA.business.id}"]`)
      await expect(adminPage.locator('[data-testid="admin-fee-feedback"]')).toBeVisible()
      await expect(
        adminPage.locator(`[data-testid="admin-biz-fee-cell-${bizA.business.id}"]`),
      ).toContainText('۰٪ (رایگان)')

      await adminPage.click(`[data-testid="admin-edit-fee-${bizB.business.id}"]`)
      await adminPage.fill(`[data-testid="admin-fee-rate-input-${bizB.business.id}"]`, '0.5')
      await adminPage.selectOption(
        `[data-testid="admin-fee-duration-${bizB.business.id}"]`,
        '1_YEAR',
      )
      await adminPage.fill(
        `[data-testid="admin-fee-note-${bizB.business.id}"]`,
        'تخفیف ۱ ساله ۵۰ درصدی کارمزد',
      )
      await adminPage.click(`[data-testid="admin-save-fee-${bizB.business.id}"]`)
      await expect(
        adminPage.locator(`[data-testid="admin-biz-fee-cell-${bizB.business.id}"]`),
      ).toContainText('۰.۵٪')

      // Verify bulk early-cohort campaign endpoint (50 first businesses, 5 years, 0%)
      await expect(adminPage.locator('[data-testid="admin-bulk-fee-panel"]')).toBeVisible()
      const bulkRes = await adminPage.request.post('/api/v1/admin/businesses', {
        data: {
          limit: 50,
          platformFeePercent: 0,
          durationPreset: '5_YEARS',
          platformFeeNote: 'کمپین تست ۵۰ کسب‌وکار اول',
        },
      })
      expect(bulkRes.ok()).toBe(true)
      const bulkJson = await bulkRes.json()
      expect(bulkJson.updatedCount).toBeGreaterThanOrEqual(2)
      expect(bulkJson.platformFeeRateBps).toBe(0)

      // Restore Biz B to 0.5% specifically so we test both 0% and 0.5% end-to-end below
      const restoreB = await adminPage.request.patch('/api/v1/admin/businesses', {
        data: {
          businessId: bizB.business.id,
          platformFeePercent: 0.5,
          durationPreset: '1_YEAR',
          platformFeeNote: 'تخفیف ۱ ساله ۵۰ درصدی کارمزد',
        },
      })
      expect(restoreB.ok()).toBe(true)
    } finally {
      await adminCtx.close()
    }

    // 5. Customer executes ONLINE and CASH bookings on Biz A (0%) and ONLINE on Biz B (0.5%)
    const custCtx = await browser.newContext()
    const custPage = await custCtx.newPage()
    try {
      const custPhone = uniquePhone('p4feecust')
      await signInViaApi(custPage, custPhone)

      // Biz A Online 400k -> base=4000, discount=4000, fee=0
      const bA1Res = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: bizA.service.id,
          attendeeName: 'مشتری آنلاین رایگان',
          attendeePhone: custPhone,
          startTime: '2026-12-08T06:30:00.000Z',
          paymentMethod: 'ONLINE',
          gateway: 'ZARINPAL',
        },
      })
      expect(bA1Res.ok()).toBe(true)
      const bA1Json = await bA1Res.json()
      expect(bA1Json.booking.basePlatformFeeToman).toBe(4000)
      expect(bA1Json.booking.platformFeeDiscountToman).toBe(4000)
      expect(bA1Json.booking.platformFeeToman).toBe(0)

      const verifyARes = await custPage.request.post('/api/v1/payments/verify', {
        data: { authority: bA1Json.authority, status: 'OK' },
      })
      expect(verifyARes.ok()).toBe(true)

      // Biz A Cash 400k -> base=4000, discount=4000, fee=0 (no CASH_FEE_OWED ledger deduction)
      const bA2Res = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: bizA.service.id,
          attendeeName: 'مشتری نقدی رایگان',
          attendeePhone: custPhone,
          startTime: '2026-12-08T08:00:00.000Z',
          paymentMethod: 'CASH',
        },
      })
      expect(bA2Res.ok()).toBe(true)
      const bA2Json = await bA2Res.json()
      expect(bA2Json.booking.basePlatformFeeToman).toBe(4000)
      expect(bA2Json.booking.platformFeeDiscountToman).toBe(4000)
      expect(bA2Json.booking.platformFeeToman).toBe(0)

      // Biz B Online 400k -> base=4000, discount=2000, fee=2000
      const bB1Res = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: bizB.service.id,
          attendeeName: 'مشتری نیم‌درصد',
          attendeePhone: custPhone,
          startTime: '2026-12-08T09:00:00.000Z',
          paymentMethod: 'ONLINE',
          gateway: 'ZARINPAL',
        },
      })
      expect(bB1Res.ok()).toBe(true)
      const bB1Json = await bB1Res.json()
      expect(bB1Json.booking.basePlatformFeeToman).toBe(4000)
      expect(bB1Json.booking.platformFeeDiscountToman).toBe(2000)
      expect(bB1Json.booking.platformFeeToman).toBe(2000)

      const verifyBRes = await custPage.request.post('/api/v1/payments/verify', {
        data: { authority: bB1Json.authority, status: 'OK' },
      })
      expect(verifyBRes.ok()).toBe(true)
    } finally {
      await custCtx.close()
    }

    // 6. Verify Business Finance Wallet & Ledger balances (0 fee deducted for Biz A, 2000 for Biz B)
    const finARes = await page.request.get(`/api/v1/finance?businessId=${bizA.business.id}`)
    expect(finARes.ok()).toBe(true)
    const finA = await finARes.json()
    expect(finA.balanceToman).toBe(400000) // Full 400k online credited, 0 fee deducted for online or cash
    expect(finA.totalBasePlatformFeeToman).toBe(8000)
    expect(finA.totalPlatformFeeDiscountToman).toBe(8000)
    expect(finA.totalPlatformFeeToman).toBe(0)
    expect(finA.feePolicy.effectiveFeeBps).toBe(0)
    expect(finA.ledger.every((l: { entryType: string }) => l.entryType === 'MERCHANT_CREDIT')).toBe(
      true,
    )

    const finBRes = await page.request.get(`/api/v1/finance?businessId=${bizB.business.id}`)
    expect(finBRes.ok()).toBe(true)
    const finB = await finBRes.json()
    expect(finB.balanceToman).toBe(398000) // 400k - 2k (0.5%)
    expect(finB.totalBasePlatformFeeToman).toBe(4000)
    expect(finB.totalPlatformFeeDiscountToman).toBe(2000)
    expect(finB.totalPlatformFeeToman).toBe(2000)
    expect(finB.feePolicy.effectiveFeeBps).toBe(50)

    // 7. Verify Reports API (analytics, monthly JSON & CSV) preserve 0 fee + show base & discount
    const repARes = await page.request.get(`/api/v1/reports?businessId=${bizA.business.id}`)
    expect(repARes.ok()).toBe(true)
    const repA = await repARes.json()
    expect(repA.summary.netRevenueToman).toBe(800000)
    expect(repA.summary.basePlatformFeeToman).toBe(8000)
    expect(repA.summary.platformFeeDiscountToman).toBe(8000)
    expect(repA.summary.platformFee1PctToman).toBe(0)
    expect(repA.summary.merchantNetToman).toBe(800000)

    const monthlyARes = await page.request.get(
      `/api/v1/reports/monthly?businessId=${bizA.business.id}&months=6`,
    )
    expect(monthlyARes.ok()).toBe(true)
    const monthlyA = await monthlyARes.json()
    expect(monthlyA.totals.basePlatformFeeToman).toBe(8000)
    expect(monthlyA.totals.platformFeeDiscountToman).toBe(8000)
    expect(monthlyA.totals.platformFee1PctToman).toBe(0)
    expect(monthlyA.totals.merchantNetToman).toBe(800000)

    const monthlyCsvRes = await page.request.get(
      `/api/v1/reports/monthly?businessId=${bizA.business.id}&months=6&format=csv`,
    )
    expect(monthlyCsvRes.ok()).toBe(true)
    const monthlyCsv = await monthlyCsvRes.text()
    expect(monthlyCsv).toContain('کارمزد پایه ۱٪ (تومان)')
    expect(monthlyCsv).toContain('تخفیف کارمزد پلتفرم (تومان)')
    expect(monthlyCsv).toContain('کارمزد خالص کسری (تومان)')

    // 8. Verify Owner Audit Log recorded PLATFORM_FEE_POLICY_UPDATED
    const auditARes = await page.request.get(`/api/v1/audit-logs?businessId=${bizA.business.id}`)
    expect(auditARes.ok()).toBe(true)
    const auditA = await auditARes.json()
    expect(
      auditA.logs.some((l: { action: string }) => l.action === 'PLATFORM_FEE_POLICY_UPDATED'),
    ).toBe(true)

    // 9. Verify Owner Dashboard UI (/dashboard/finance & /dashboard/reports) displays waiver banner & breakdown
    await page.goto('/dashboard/finance')
    await page.selectOption('[data-testid="finance-business-select"]', bizA.business.id)
    await expect(page.locator('[data-testid="finance-fee-waiver-banner"]')).toContainText(
      '۰٪ (رایگان)',
    )
    await expect(page.locator('[data-testid="finance-net-fee-value"]')).toContainText('۰ تومان')

    await page.goto('/dashboard/reports')
    await page.selectOption('[data-testid="reports-business-select"]', bizA.business.id)
    await expect(page.locator('[data-testid="reports-fee-waiver-banner"]')).toContainText(
      '۰٪ (رایگان)',
    )
    await expect(page.locator('[data-testid="monthly-net-fee-value"]')).toContainText('۰ تومان')
  })
})


