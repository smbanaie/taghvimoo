// tests/e2e/p4-central-events-fee-audit.spec.ts
// End-to-end verification for:
// 1) Super Admin fee waiver/modification audit trail on BusinessAuditLogsPage
//    (includes businessId, fee percentage delta, and admin actor).
// 2) Central Event Dispatcher & Dual-Audience Viewers (SuperAdminPage per-business
//    + all-business viewer, and BusinessAuditLogsPage) for reservations, completed
//    payments, services, availability times, and header add/remove actions.
import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

const preinstalledHeadless =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
if (fs.existsSync(preinstalledHeadless)) {
  test.use({ video: 'off', launchOptions: { executablePath: preinstalledHeadless } })
}

// Valid 1x1 PNG buffer for header upload tests
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Z0s0AAAAASUVORK5CYII=',
  'base64',
)

test.describe('Phase P4 — Fee Waiver Audit Traceability & Central Event Dispatcher/Viewer', () => {
  test('Tracks Super Admin fee waiver & modifications with businessId, fee % delta, and admin identity in BusinessAuditLogsPage, and dispatches all domain events to SuperAdmin & Business viewers', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('evt_own')
    const secondOwnerPhone = uniquePhone('evt_own2')
    const custPhone = uniquePhone('evt_cust')
    const ts = Date.now().toString().slice(-6)

    // 1. Owner A creates Business A
    await signInViaApi(page, ownerPhone)
    const bizARes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک تخصصی بهار',
        slug: `bahar-events-${ts}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: true,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizARes.ok()).toBe(true)
    const { business: bizA, branches: branchesA } = await bizARes.json()

    // Owner B creates Business B (to test per-business isolation in Central Event Viewer)
    const ownerBCtx = await browser.newContext()
    const ownerBPage = await ownerBCtx.newPage()
    let bizB: { id: string; name: string }
    try {
      await signInViaApi(ownerBPage, secondOwnerPhone)
      const bizBRes = await ownerBPage.request.post('/api/v1/businesses', {
        data: {
          name: 'آرایشگاه ماهور دوم',
          slug: `mahoor-other-${ts}`,
          categoryId: 'salon',
          city: 'تهران',
          isPublic: false,
        },
      })
      expect(bizBRes.ok()).toBe(true)
      bizB = (await bizBRes.json()).business
    } finally {
      await ownerBCtx.close()
    }

    // RBAC check: regular owner cannot access Super Admin Central Event Viewer API
    const forbiddenEvents = await page.request.get('/api/v1/admin/events')
    expect(forbiddenEvents.status()).toBe(403)
    const forbiddenCrossAudit = await page.request.get(
      `/api/v1/audit-logs?businessId=${bizB.id}`,
    )
    expect(forbiddenCrossAudit.status()).toBe(403)

    // 2. Owner A performs lifecycle actions:
    //    - Add service & update service
    //    - Add availability & update availability
    //    - Upload custom header, save, then click "حذف تصویر هدر" button
    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: bizA.id,
        branchId: branchesA[0].id,
        title: 'Consult Plus',
        titleFa: 'مشاوره تخصصی رویدادها',
        duration: 45,
        priceToman: 500000,
      },
    })
    expect(svcRes.status()).toBe(201)
    const { service } = await svcRes.json()

    const svcPatch = await page.request.patch(`/api/v1/services/${service.id}`, {
      data: { priceToman: 600000 },
    })
    expect(svcPatch.ok()).toBe(true)

    const availRes = await page.request.post('/api/availability', {
      data: {
        weekday: 1,
        startTime: '09:00',
        endTime: '17:00',
      },
    })
    expect(availRes.ok()).toBe(true)
    const { availability } = await availRes.json()

    const availPatch = await page.request.patch(`/api/availability/${availability.id}`, {
      data: { startTime: '09:30', endTime: '17:30' },
    })
    expect(availPatch.ok()).toBe(true)

    // Upload & save header, then remove via /dashboard/businesses UI button
    await page.goto('/dashboard/businesses')
    await page.setInputFiles('[data-testid="upload-header-input"]', {
      name: 'custom-header.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    })
    const removeBtn = page.locator('[data-testid="remove-header-btn"]')
    await expect(removeBtn).toBeVisible()
    await page.click('button[type="submit"]')
    await expect(page.locator('body')).toContainText('تنظیمات کسب‌وکار با موفقیت ذخیره شد.')

    await removeBtn.click()
    await expect(page.locator('body')).toContainText('تصویر هدر اختصاصی حذف شد.')
    await expect(removeBtn).toBeHidden()

    // 3. Customer reserves slot with ONLINE payment & verifies payment -> RESERVATION_CREATED + PAYMENT_COMPLETED
    const custCtx = await browser.newContext()
    const custPage = await custCtx.newPage()
    try {
      await signInViaApi(custPage, custPhone)
      const bkRes = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: service.id,
          attendeeName: 'مشتری رویداد تست',
          attendeePhone: custPhone,
          startTime: '2026-12-09T06:30:00.000Z',
          paymentMethod: 'ONLINE',
          gateway: 'ZARINPAL',
        },
      })
      expect(bkRes.ok()).toBe(true)
      const bkJson = await bkRes.json()
      expect(bkJson.authority).toBeTruthy()

      const verifyRes = await custPage.request.post('/api/v1/payments/verify', {
        data: { authority: bkJson.authority, status: 'OK' },
      })
      expect(verifyRes.ok()).toBe(true)
    } finally {
      await custCtx.close()
    }

    // 4. Super Admin applies 0% waiver (5 years) and then modifies to 0.5% (1 year) on /admin UI
    const adminCtx = await browser.newContext()
    const adminPage = await adminCtx.newPage()
    try {
      await signInViaApi(adminPage, '۰۹۱۲۰۰۰۰۰۰۰')
      await adminPage.goto('/admin')

      // Apply 0% waiver
      await adminPage.click(`[data-testid="admin-edit-fee-${bizA.id}"]`)
      await adminPage.fill(`[data-testid="admin-fee-rate-input-${bizA.id}"]`, '0')
      await adminPage.selectOption(`[data-testid="admin-fee-duration-${bizA.id}"]`, '5_YEARS')
      await adminPage.fill(
        `[data-testid="admin-fee-note-${bizA.id}"]`,
        'معافیت اولیه ۵ ساله',
      )
      await adminPage.click(`[data-testid="admin-save-fee-${bizA.id}"]`)
      await expect(adminPage.locator('[data-testid="admin-fee-feedback"]')).toBeVisible()

      // Modify fee to 0.5%
      await adminPage.click(`[data-testid="admin-edit-fee-${bizA.id}"]`)
      await adminPage.fill(`[data-testid="admin-fee-rate-input-${bizA.id}"]`, '0.5')
      await adminPage.selectOption(`[data-testid="admin-fee-duration-${bizA.id}"]`, '1_YEAR')
      await adminPage.fill(
        `[data-testid="admin-fee-note-${bizA.id}"]`,
        'تعدیل کارمزد به نیم درصد',
      )
      await adminPage.click(`[data-testid="admin-save-fee-${bizA.id}"]`)
      await expect(adminPage.locator(`[data-testid="admin-biz-fee-cell-${bizA.id}"]`)).toContainText(
        '۰.۵٪',
      )

      // Check SuperAdmin Central Event Viewer (All businesses -> includes Business B creation)
      const viewer = adminPage.locator('[data-testid="admin-events-viewer"]')
      await expect(viewer).toBeVisible()
      const eventsBody = adminPage.locator('[data-testid="admin-events-table-body"]')
      await expect(eventsBody).toContainText('آرایشگاه ماهور دوم')
      await expect(eventsBody).toContainText('کلینیک تخصصی بهار')

      // Filter per business via row "رویدادها" button -> excludes Business B & shows all Business A events
      await adminPage.click(`[data-testid="admin-view-events-${bizA.id}"]`)
      await expect(
        adminPage.locator('[data-testid="admin-events-business-select"]'),
      ).toHaveValue(bizA.id)
      await expect(eventsBody).not.toContainText('آرایشگاه ماهور دوم')

      await expect(
        eventsBody.locator('[data-testid="admin-event-row-PLATFORM_FEE_POLICY_UPDATED"]').first(),
      ).toContainText('از ۰٪ به ۰.۵٪')
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-RESERVATION_CREATED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-PAYMENT_COMPLETED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-SERVICE_CREATED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-SERVICE_UPDATED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-AVAILABILITY_UPDATED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-HEADER_ADDED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-HEADER_REMOVED"]').first(),
      ).toBeVisible()

      // Filter by entityType PAYMENT in Central Event Viewer
      await adminPage.selectOption('[data-testid="admin-events-entity-select"]', 'PAYMENT')
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-PAYMENT_COMPLETED"]').first(),
      ).toBeVisible()
      await expect(
        eventsBody.locator('[data-testid="admin-event-row-SERVICE_CREATED"]'),
      ).toHaveCount(0)
    } finally {
      await adminCtx.close()
    }

    // 5. Business Owner verifies /dashboard/audit-logs (BusinessAuditLogsPage)
    //    Displays fee waiver log with businessId, fee % delta, admin actor, AND all lifecycle events.
    await page.goto('/dashboard/audit-logs')
    const auditBody = page.locator('[data-testid="audit-log-table-body"]')
    await expect(auditBody).toBeVisible()

    const feeAuditRows = auditBody.locator('[data-testid="audit-row-PLATFORM_FEE_POLICY_UPDATED"]')
    await expect(feeAuditRows).toHaveCount(2)
    // Most recent is 0% -> 0.5%, older is 1% -> 0%
    await expect(feeAuditRows.nth(0)).toContainText(bizA.id)
    await expect(feeAuditRows.nth(0)).toContainText('از ۰٪ به ۰.۵٪')
    await expect(feeAuditRows.nth(0)).toContainText('مدیر ارشد سامانه')
    await expect(feeAuditRows.nth(0)).toContainText('ادمین کل پلتفرم')

    await expect(feeAuditRows.nth(1)).toContainText(bizA.id)
    await expect(feeAuditRows.nth(1)).toContainText('از ۱٪ به ۰٪')

    // All domain events visible to business owner in Audit Logs UI
    await expect(auditBody.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toBeVisible()
    await expect(auditBody.locator('[data-testid="audit-row-PAYMENT_COMPLETED"]')).toBeVisible()
    await expect(auditBody.locator('[data-testid="audit-row-SERVICE_CREATED"]')).toBeVisible()
    await expect(auditBody.locator('[data-testid="audit-row-SERVICE_UPDATED"]')).toBeVisible()
    await expect(
      auditBody.locator('[data-testid="audit-row-AVAILABILITY_UPDATED"]').first(),
    ).toBeVisible()
    await expect(auditBody.locator('[data-testid="audit-row-HEADER_ADDED"]').first()).toBeVisible()
    await expect(auditBody.locator('[data-testid="audit-row-HEADER_REMOVED"]')).toBeVisible()
  })

  test('ActivityLogs component streams real-time reservation & service events over SSE filtered by business and enforces stream RBAC', async ({
    page,
    browser,
  }) => {
    const ownerPhone = uniquePhone('live_own')
    const outsiderPhone = uniquePhone('live_out')
    const custPhone = uniquePhone('live_cust')
    const ts = Date.now().toString().slice(-6)

    // Unauthenticated SSE stream check -> 401
    const unauthCtx = await browser.newContext()
    try {
      const unauthRes = await unauthCtx.request.get('/api/v1/events/stream?businessId=any')
      expect(unauthRes.status()).toBe(401)
    } finally {
      await unauthCtx.close()
    }

    // Owner signs in and creates two businesses to verify per-business switching
    await signInViaApi(page, ownerPhone)
    const biz1Res = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'مجموعه زنده یک',
        slug: `live-biz1-${ts}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: true,
      },
    })
    expect(biz1Res.ok()).toBe(true)
    const { business: biz1, branches: branches1 } = await biz1Res.json()

    const biz2Res = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'مجموعه زنده دو',
        slug: `live-biz2-${ts}`,
        categoryId: 'salon',
        city: 'شیراز',
        isPublic: false,
      },
    })
    expect(biz2Res.ok()).toBe(true)
    const { business: biz2 } = await biz2Res.json()

    // Outsider RBAC checks on SSE stream
    const outsiderCtx = await browser.newContext()
    const outsiderPage = await outsiderCtx.newPage()
    try {
      await signInViaApi(outsiderPage, outsiderPhone)
      const forbiddenBizStream = await outsiderPage.request.get(
        `/api/v1/events/stream?businessId=${biz1.id}`,
      )
      expect(forbiddenBizStream.status()).toBe(403)
      const forbiddenAdminStream = await outsiderPage.request.get(
        '/api/v1/events/stream?scope=admin',
      )
      expect(forbiddenAdminStream.status()).toBe(403)
    } finally {
      await outsiderCtx.close()
    }

    // Create service + availability on Business 1 before opening /dashboard/activity-logs
    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: biz1.id,
        branchId: branches1[0].id,
        title: 'Live Consult',
        titleFa: 'مشاوره زنده اولیه',
        duration: 30,
        priceToman: 350000,
      },
    })
    expect(svcRes.status()).toBe(201)
    const { service } = await svcRes.json()

    await page.request.post('/api/availability', {
      data: { weekday: 2, startTime: '08:00', endTime: '18:00' },
    })

    // Navigate to new /dashboard/activity-logs and wait for real-time EventSource connection
    await page.goto('/dashboard/activity-logs')
    const panel = page.locator('[data-testid="activity-logs-panel"]')
    await expect(panel).toBeVisible()
    await expect(page.locator('[data-testid="activity-live-status"]')).toContainText(
      'اتصال زنده برقرار است',
    )

    // Switch to Business 2 -> only Business 2 events shown; switch back to Business 1
    await page.selectOption('[data-testid="audit-business-select"]', biz2.id)
    const tableBody = page.locator('[data-testid="audit-log-table-body"]')
    await expect(tableBody).toContainText('مجموعه زنده دو')
    await expect(tableBody).not.toContainText('مشاوره زنده اولیه')

    await page.selectOption('[data-testid="audit-business-select"]', biz1.id)
    await expect(tableBody).toContainText('مشاوره زنده اولیه')
    await expect(tableBody.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toHaveCount(0)

    // Wait for live SSE connection on Business 1 after switching back
    await expect(page.locator('[data-testid="activity-live-status"]')).toContainText(
      'اتصال زنده برقرار است',
    )

    // Trigger live mutations WITHOUT reloading `/dashboard/activity-logs`:
    // (a) Customer creates a new reservation from an independent browser context
    // (b) Service price is updated via API
    const custCtx = await browser.newContext()
    const custPage = await custCtx.newPage()
    try {
      await signInViaApi(custPage, custPhone)
      const bkRes = await custPage.request.post('/api/bookings', {
        data: {
          eventTypeId: service.id,
          attendeeName: 'کاربر جریان زنده',
          attendeePhone: custPhone,
          startTime: '2026-12-10T07:00:00.000Z',
          paymentMethod: 'CASH',
        },
      })
      expect(bkRes.ok()).toBe(true)
    } finally {
      await custCtx.close()
    }

    const patchSvcRes = await page.request.patch(`/api/v1/services/${service.id}`, {
      data: { priceToman: 420000, titleFa: 'مشاوره زنده ارتقایافته' },
    })
    expect(patchSvcRes.ok()).toBe(true)

    // Assert BOTH events appear live in the open ActivityLogs table without reloading
    await expect(tableBody.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toBeVisible({
      timeout: 10000,
    })
    await expect(tableBody).toContainText('کاربر جریان زنده')
    await expect(tableBody.locator('[data-testid="audit-row-SERVICE_UPDATED"]')).toBeVisible({
      timeout: 10000,
    })

    // Test quick category filter ("خدمات" hides booking row; "همه" restores both)
    await page.click('[data-testid="activity-quick-filter-SERVICE"]')
    await expect(tableBody.locator('[data-testid="audit-row-SERVICE_UPDATED"]')).toBeVisible()
    await expect(tableBody.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toHaveCount(0)

    await page.click('[data-testid="activity-quick-filter-ALL"]')
    await expect(tableBody.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toBeVisible()

    // Also confirm compact ActivityLogs widget renders on /dashboard home and filters by business
    await page.goto('/dashboard')
    await expect(page.locator('[data-testid="activity-logs-panel"]')).toBeVisible()
    await page.selectOption('[data-testid="audit-business-select"]', biz1.id)
    await expect(page.locator('[data-testid="audit-row-RESERVATION_CREATED"]')).toBeVisible()
  })
})

