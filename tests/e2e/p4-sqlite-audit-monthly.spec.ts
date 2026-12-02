// tests/e2e/p4-sqlite-audit-monthly.spec.ts
// End-to-end verification for:
// 1) Dual-DB setup (SQLite test DB via prisma/schema.test.prisma + PG18 Prod Docker Compose + DATABASE-DESIGN.md)
// 2) Full Business Admin Audit Log (BusinessAuditLog, private note redaction, RBAC, beside Inbox in UI)
// 3) Comprehensive Monthly Management Reports (Business Owner & Super Admin, CSV export, UI)
import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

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
            platformFeeToman: 5000,
          },
        })

        await tx.ledgerEntry.create({
          data: {
            businessId: bizId,
            entryType: 'PLATFORM_FEE',
            amountToman: 5000,
            balanceAfterToman: 495000,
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
        },
      })

      expect(fetched).toBeTruthy()
      expect(fetched.branches).toHaveLength(1)
      expect(fetched.auditLogs).toHaveLength(1)
      expect(fetched.auditLogs[0].action).toBe('SERVICE_CREATED')
      expect(fetched.ledgerEntries[0].amountToman).toBe(5000)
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
})
