// tests/e2e/p4-bots-test-login-concurrency.spec.ts
// End-to-end verification for:
// 1) OTP-free Password Login + Scrollable Quick-Login Test User List (/login & /auth)
// 2) P4-1 Telegram Bot Webhook (/start, /book, /link, inline approve) + Telegram Mini App (/tg)
// 3) P4-2 Instagram DM Booking Bot Webhook (GET verification, referral bio link, DM booking)
// 4) P4-3 Distributed Rate Limiter (rateLimitAsync) + Concurrent Booking Slot Mutex Lock
import fs from 'node:fs'
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'
import { rateLimitAsync } from '../../src/lib/security/rate-limit'

const preinstalledHeadless =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell'
if (fs.existsSync(preinstalledHeadless)) {
  test.use({ video: 'off', launchOptions: { executablePath: preinstalledHeadless } })
}

function pickUniqueOpenYmd(offsetDays = 0): string {
  const baseMs = Date.UTC(2028, 0, 1) // Jan 1, 2028
  const dayOffset = ((Math.floor(Date.now() / 1000) + offsetDays * 3) % 320) + 1
  const candidate = new Date(baseMs + dayOffset * 86400 * 1000)
  // Avoid Friday (UTC day 5) since seeded availability covers Sat–Thu
  if (candidate.getUTCDay() === 5) {
    candidate.setUTCDate(candidate.getUTCDate() + 1)
  }
  return candidate.toISOString().slice(0, 10)
}

test.describe('Phase P4 — OTP-Free Test Login, Telegram/Instagram Bots & Slot Concurrency', () => {
  test('Scrollable quick-login test accounts work without OTP on /login and /auth for Admin, Business, and Customer, plus SMS OTP fallback remains functional', async ({
    page,
    browser,
  }) => {
    // 1. Check /login renders scrollable quick-login list + OTP bypass notice
    await page.goto('/login')
    await expect(page.locator('[data-testid="test-login-panel"]')).toBeVisible()
    const scrollList = page.locator('[data-testid="test-accounts-scroll-list"]')
    await expect(scrollList).toBeVisible()

    // Ensure key seeded test accounts appear with their credentials
    await expect(page.locator('[data-testid="test-account-admin"]')).toContainText('Admin@1405')
    await expect(page.locator('[data-testid="test-account-salon"]')).toContainText('Salon@1405')
    await expect(page.locator('[data-testid="test-account-dental"]')).toContainText('Dental@1405')
    await expect(page.locator('[data-testid="test-account-sepahram"]')).toContainText('Data@1405')
    await expect(page.locator('[data-testid="test-account-oxygen"]')).toContainText('Gym@1405')
    await expect(page.locator('[data-testid="test-account-sara"]')).toContainText('User@1405')
    await expect(page.locator('[data-testid="test-account-ali"]')).toContainText('User@1405')
    await expect(page.locator('[data-testid="test-account-negar"]')).toContainText('User@1405')

    // Category tabs filter correctly
    await page.click('[data-testid="test-filter-admin"]')
    await expect(page.locator('[data-testid="test-account-admin"]')).toBeVisible()
    await expect(page.locator('[data-testid="test-account-sara"]')).toBeHidden()

    await page.click('[data-testid="test-filter-customer"]')
    await expect(page.locator('[data-testid="test-account-sara"]')).toBeVisible()
    await expect(page.locator('[data-testid="test-account-admin"]')).toBeHidden()

    await page.click('[data-testid="test-filter-all"]')

    // Wrong password returns 401 and does not sign in
    const wrongRes = await page.request.post('/api/auth/password-login', {
      data: { identifier: 'admin', password: 'WrongPassword123' },
    })
    expect(wrongRes.status()).toBe(401)

    // 2. Click Super Admin test account -> enters /admin cleanly without OTP
    await page.click('[data-testid="test-account-admin"]')
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.locator('[data-testid="admin-monthly-report-section"]')).toBeVisible()

    // 3. Separate browser context: Business Owner quick-login on /auth -> /dashboard & owns seeded salon
    const bizCtx = await browser.newContext()
    const bizPage = await bizCtx.newPage()
    try {
      await bizPage.goto('/auth')
      await bizPage.click('[data-testid="test-account-salon"]')
      await expect(bizPage).toHaveURL(/\/dashboard$/)

      await bizPage.goto('/dashboard/businesses')
      await expect(bizPage.locator('body')).toContainText('استودیو پیرایش و زیبایی فرشته')
    } finally {
      await bizCtx.close()
    }

    // 4. Separate browser context: Customer quick-login -> /account
    const custCtx = await browser.newContext()
    const custPage = await custCtx.newPage()
    try {
      await custPage.goto('/auth')
      await custPage.click('[data-testid="test-filter-customer"]')
      await custPage.click('[data-testid="test-account-sara"]')
      await expect(custPage).toHaveURL(/\/account$/)
      await expect(custPage.locator('[data-testid="account-bookings-page"]')).toBeVisible()
    } finally {
      await custCtx.close()
    }

    // 5. Fallback SMS OTP card still exists & sends OTP for unseeded phones
    const otpCtx = await browser.newContext()
    const otpPage = await otpCtx.newPage()
    try {
      await otpPage.goto('/auth')
      await expect(otpPage.locator('[data-testid="auth-title"]')).toHaveText(
        'ورود با شماره همراه',
      )
      await otpPage.fill('[data-testid="phone-input"]', '09123456789')
      const sendPromise = otpPage.waitForResponse('**/api/auth/send-otp')
      await otpPage.click('[data-testid="send-otp-btn"]')
      const sendRes = await sendPromise
      expect(sendRes.ok()).toBe(true)
      await expect(otpPage.locator('[data-testid="otp-input"]')).toBeVisible()
    } finally {
      await otpCtx.close()
    }
  })

  test('P4-1: Telegram Bot webhook handles /start, /book, unlinked/authorized inline approval + audit log, and Telegram Mini App (/tg) creates TELEGRAM bookings', async ({
    page,
  }) => {
    const tgBookDate = pickUniqueOpenYmd(1)
    const tgMiniDate = pickUniqueOpenYmd(5)

    // 1. /start discovery
    const startRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      data: {
        update_id: 1001,
        message: {
          message_id: 1,
          chat: { id: 88001122 },
          from: { id: 88001122, first_name: 'تست' },
          text: '/start barbershop-farsi',
        },
      },
    })
    expect(startRes.ok()).toBe(true)
    const startJson = await startRes.json()
    expect(startJson.reply.handled).toBe(true)
    expect(startJson.reply.text).toContain('استودیو پیرایش و زیبایی فرشته')
    expect(startJson.reply.inlineKeyboard?.[0]?.[0]?.web_app?.url).toContain(
      '/tg?slug=barbershop-farsi',
    )

    // 2. /book creates booking on a requiresApproval business (sepahram-data) so we can test inline approve
    const botBookRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      data: {
        update_id: 1002,
        message: {
          message_id: 2,
          chat: { id: 88001122 },
          from: { id: 88001122, first_name: 'مشتری تلگرام' },
          text: `/book sepahram-data ${tgBookDate} 10:00 09123456788`,
        },
      },
    })
    expect(botBookRes.ok()).toBe(true)
    const botBookJson = await botBookRes.json()
    expect(botBookJson.reply.bookingId).toBeTruthy()
    expect(botBookJson.reply.text).toContain('در انتظار تایید')
    const telegramBookingId: string = botBookJson.reply.bookingId

    // 3. Unlinked chat cannot approve via inline callback (RBAC enforcement)
    const unlinkedApprove = await page.request.post('/api/v1/bots/telegram/webhook', {
      data: {
        update_id: 1003,
        callback_query: {
          id: 'cb-unlinked',
          from: { id: 999888777 },
          message: { chat: { id: 999888777 } },
          data: `approve:${telegramBookingId}`,
        },
      },
    })
    expect(unlinkedApprove.ok()).toBe(true)
    const unlinkedJson = await unlinkedApprove.json()
    expect(unlinkedJson.reply.text).toContain('متصل نیست')

    // 4. Link owner of sepahram-data (09127778899) to Telegram chat id 77009911, then approve
    const ownerChatId = 77009911
    const linkRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      data: {
        update_id: 1004,
        message: {
          message_id: 3,
          chat: { id: ownerChatId },
          from: { id: ownerChatId, first_name: 'مجتبی' },
          text: '/link 09127778899',
        },
      },
    })
    expect(linkRes.ok()).toBe(true)
    const linkJson = await linkRes.json()
    expect(linkJson.reply.text).toContain('با موفقیت به تلگرام متصل شد')

    const approveRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      data: {
        update_id: 1005,
        callback_query: {
          id: 'cb-owner-approve',
          from: { id: ownerChatId },
          message: { chat: { id: ownerChatId } },
          data: `approve:${telegramBookingId}`,
        },
      },
    })
    expect(approveRes.ok()).toBe(true)
    const approveJson = await approveRes.json()
    expect(approveJson.reply.text).toContain('تایید و قطعی شد')

    // Verify audit log recorded BOOKING_APPROVED_TELEGRAM for sepahram-data owner
    await page.goto('/auth')
    await page.click('[data-testid="test-account-sepahram"]')
    await expect(page).toHaveURL(/\/dashboard$/)
    const auditRes = await page.request.get('/api/v1/audit-logs?businessId=biz-data-sepahram')
    expect(auditRes.ok()).toBe(true)
    const auditData = await auditRes.json()
    expect(
      auditData.logs.some(
        (l: { action: string; entityId: string }) =>
          l.action === 'BOOKING_APPROVED_TELEGRAM' && l.entityId === telegramBookingId,
      ),
    ).toBe(true)

    // 5. Telegram Mini App (/tg) interactive booking flow
    await page.goto('/tg?slug=barbershop-farsi')
    await expect(page.locator('[data-testid="tg-mini-app"]')).toBeVisible()
    await expect(page.locator('[data-testid="tg-business-select"]')).toHaveValue(
      'barbershop-farsi',
    )

    await page.fill('[data-testid="jalali-date-input"]', tgMiniDate)
    const tgSlot = page.locator('[data-testid="tg-slot-option"]').first()
    await expect(tgSlot).toBeVisible()
    await tgSlot.click()

    await page.fill('[data-testid="tg-name-input"]', 'کاربر مینی‌اپ تلگرام')
    await page.fill('[data-testid="tg-phone-input"]', '09123456788')
    const bookResPromise = page.waitForResponse('**/api/bookings')
    await page.click('[data-testid="tg-submit-btn"]')
    const bookRes = await bookResPromise
    expect(bookRes.ok()).toBe(true)
    const bookPayload = await bookRes.json()
    expect(bookPayload.booking.sourceChannel).toBe('TELEGRAM')
    await expect(page.locator('[data-testid="tg-booking-confirmed"]')).toBeVisible()
  })

  test('P4-2: Instagram DM Bot verifies Meta webhook, resolves bio referral links, and creates INSTAGRAM bookings', async ({
    page,
  }) => {
    const igDate = pickUniqueOpenYmd(11)

    // 1. Meta Webhook GET challenge handshake
    const verifyRes = await page.request.get(
      '/api/v1/bots/instagram/webhook?hub.mode=subscribe&hub.verify_token=tt-instagram-verify-dev&hub.challenge=CHALLENGE_OK_99',
    )
    expect(verifyRes.status()).toBe(200)
    expect(await verifyRes.text()).toBe('CHALLENGE_OK_99')

    const badVerifyRes = await page.request.get(
      '/api/v1/bots/instagram/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=X',
    )
    expect(badVerifyRes.status()).toBe(403)

    // 2. Bio deep-link attribution + DM booking creation (`sourceChannel = INSTAGRAM`)
    const dmRes = await page.request.post('/api/v1/bots/instagram/webhook', {
      data: {
        object: 'instagram',
        entry: [
          {
            id: 'ig-page-1',
            messaging: [
              {
                sender: { id: 'ig-user-101' },
                referral: { ref: 'slug:barbershop-farsi' },
              },
              {
                sender: { id: 'ig-user-102' },
                message: { text: `رزرو barbershop-farsi ${igDate} 10:00 09124445566` },
              },
            ],
          },
        ],
      },
    })
    expect(dmRes.ok()).toBe(true)
    const dmJson = await dmRes.json()
    expect(dmJson.replies).toHaveLength(2)
    expect(dmJson.replies[0].sourceChannel).toBe('INSTAGRAM')
    expect(dmJson.replies[0].text).toContain('استودیو پیرایش و زیبایی فرشته')
    expect(dmJson.replies[1].sourceChannel).toBe('INSTAGRAM')
    expect(dmJson.replies[1].bookingId).toBeTruthy()
    expect(dmJson.replies[1].text).toContain('کانال اینستاگرام')
  })

  test('P4-3: Distributed rate limiter enforces quota and concurrent booking mutex prevents double bookings on identical 1-staff slot', async ({
    page,
  }) => {
    // 1. Async distributed rate limiter checks (uses Upstash REST if configured, else memory store)
    const rlKey = `test-rl-${Date.now()}`
    const r1 = await rateLimitAsync(rlKey, { max: 2, windowMs: 60_000 })
    const r2 = await rateLimitAsync(rlKey, { max: 2, windowMs: 60_000 })
    const r3 = await rateLimitAsync(rlKey, { max: 2, windowMs: 60_000 })
    expect(r1.allowed).toBe(true)
    expect(r2.allowed).toBe(true)
    expect(r3.allowed).toBe(false)
    expect(r3.remaining).toBe(0)

    // 2. Create isolated 1-staff business & service, then race 5 concurrent bookings on same slot
    const ownerPhone = uniquePhone('raceown')
    await signInViaApi(page, ownerPhone)

    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'آزمایشگاه همزمانی رزرو',
        slug: `race-biz-${Date.now().toString().slice(-6)}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: false,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches } = await bizRes.json()

    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        title: 'Single Slot Consult',
        titleFa: 'مشاوره تک‌ظرفیتی',
        duration: 30,
        capacity: 1,
        priceToman: 250000,
      },
    })
    expect(svcRes.ok()).toBe(true)
    const { service } = await svcRes.json()

    const targetStartTime = '2027-03-10T07:30:00.000Z'
    const raceRequests = Array.from({ length: 5 }, (_, idx) =>
      page.request.post('/api/bookings', {
        data: {
          eventTypeId: service.id,
          attendeeName: `مشتری همزمان ${idx + 1}`,
          attendeePhone: `0912000110${idx}`,
          startTime: targetStartTime,
          paymentMethod: 'CASH',
          sourceChannel: 'WEB',
        },
      }),
    )

    const raceResponses = await Promise.all(raceRequests)
    const statuses = raceResponses.map((r) => r.status())
    const okCount = statuses.filter((s) => s === 200).length
    const conflictCount = statuses.filter((s) => s === 409).length

    expect(okCount).toBe(1)
    expect(conflictCount).toBe(4)

    // Confirm database/store holds strictly 1 booking for that business
    const listRes = await page.request.get(`/api/bookings?businessId=${business.id}`)
    expect(listRes.ok()).toBe(true)
    const listJson = await listRes.json()
    expect(listJson.bookings).toHaveLength(1)
  })
})
