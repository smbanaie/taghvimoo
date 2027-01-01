// tests/e2e/p4-bots-test-login-concurrency.spec.ts
// End-to-end verification for:
// 1) OTP-free Password Login + Scrollable Quick-Login Test User List (/login & /auth)
// 2) P4-1 Telegram Bot Webhook (/start, /book, /link, inline approve) + Telegram Mini App (/tg)
// 3) P4-2 Instagram DM Booking Bot Webhook (GET verification, referral bio link, DM booking)
// 4) P4-3 Distributed Rate Limiter (rateLimitAsync) + Concurrent Booking Slot Mutex Lock
import crypto from 'node:crypto'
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
  test('Test login is disabled by default without ALLOW_TEST_ACCOUNTS=1, plaintext passwords are never exposed, and SMS OTP works cleanly', async ({
    page,
  }) => {
    const listRes = await page.request.get('/api/auth/test-accounts')
    expect(listRes.status()).toBe(200)
    const bodyText = await listRes.text()
    expect(bodyText).not.toContain('Admin@1405')
    expect(bodyText).not.toContain('Salon@1405')
    expect(bodyText).not.toContain('Dental@1405')
    expect(bodyText).not.toContain('Data@1405')
    expect(bodyText).not.toContain('Gym@1405')
    expect(bodyText).not.toContain('User@1405')

    const listJson = JSON.parse(bodyText) as { enabled: boolean; accounts: unknown[] }
    const testLoginAllowed =
      process.env.ALLOW_TEST_ACCOUNTS === '1' && process.env.NODE_ENV !== 'production'
    if (!testLoginAllowed) {
      expect(listJson.enabled).toBe(false)
      expect(listJson.accounts).toEqual([])
    }

    await page.goto('/login')
    const loginHtml = await page.content()
    expect(loginHtml).not.toContain('Admin@1405')
    expect(loginHtml).not.toContain('Salon@1405')
    expect(loginHtml).not.toContain('User@1405')

    const badRes = await page.request.post('/api/auth/password-login', {
      data: { identifier: 'admin', password: 'WrongPassword123' },
    })
    expect(badRes.status()).toBe(testLoginAllowed ? 401 : 403)

    await page.goto('/auth')
    await expect(page.locator('[data-testid="auth-title"]')).toHaveText(
      'ورود با شماره همراه',
    )
    await page.fill('[data-testid="phone-input"]', '09123456789')
    const sendPromise = page.waitForResponse('**/api/auth/send-otp')
    await page.click('[data-testid="send-otp-btn"]')
    const sendRes = await sendPromise
    expect(sendRes.ok()).toBe(true)
    await expect(page.locator('[data-testid="otp-input"]')).toBeVisible()
  })

  test('P4-1a: Telegram webhook fails closed without secret when unconfigured and Mini App (/tg) creates TELEGRAM bookings', async ({
    page,
  }) => {
    const tgMiniDate = pickUniqueOpenYmd(5)
    const tgSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || ''

    if (!tgSecret) {
      const deniedRes = await page.request.post('/api/v1/bots/telegram/webhook', {
        data: {
          update_id: Math.floor(Date.now() % 1_000_000_000),
          message: { message_id: 1, chat: { id: 88001122 }, text: '/start barbershop-farsi' },
        },
      })
      expect(deniedRes.status()).toBe(403)
    }

    // Telegram Mini App (/tg) interactive booking flow always works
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
    // Pick in-person cash payment so the mini app shows the confirmation state
    // instead of redirecting to the online payment gateway page.
    await page.click('[data-testid="tg-pay-cash"]')
    const bookResPromise = page.waitForResponse('**/api/bookings')
    await page.click('[data-testid="tg-submit-btn"]')
    const bookRes = await bookResPromise
    expect(bookRes.ok()).toBe(true)
    const bookPayload = await bookRes.json()
    expect(bookPayload.booking.sourceChannel).toBe('TELEGRAM')
    await expect(page.locator('[data-testid="tg-booking-confirmed"]')).toBeVisible()
  })

  test('P4-1b: Telegram full webhook flow (unique update_ids, one-time link code, approve & audit)', async ({
    page,
  }) => {
    const tgSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || ''
    test.skip(!tgSecret, 'TELEGRAM_WEBHOOK_SECRET is not configured in this environment')

    const baseUpdateId = (Date.now() % 500_000_000) * 10
    const tgBookDate = pickUniqueOpenYmd(1)
    const tgHeaders = { 'x-telegram-bot-api-secret-token': tgSecret }

    // Wrong secret token must be rejected with 403
    const wrongSecretRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: { 'x-telegram-bot-api-secret-token': `${tgSecret}-wrong` },
      data: {
        update_id: baseUpdateId,
        message: { message_id: 99, chat: { id: 88001122 }, text: '/start barbershop-farsi' },
      },
    })
    expect(wrongSecretRes.status()).toBe(403)

    const startRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 1,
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

    // Invalid rollover date (2027-02-31) rejected
    const badDateRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 2,
        message: {
          message_id: 2,
          chat: { id: 88001122 },
          text: '/book barbershop-farsi 2027-02-31 10:00 09123456788',
        },
      },
    })
    expect((await badDateRes.json()).reply.bookingId).toBeFalsy()

    // Raw /link <phone> takeover rejected
    const takeover = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 3,
        message: {
          message_id: 3,
          chat: { id: 666555444 },
          text: '/link 09127778899',
        },
      },
    })
    expect((await takeover.json()).reply.text).not.toContain('با موفقیت')

    // Owner signs in and creates a dedicated approval-required business whose
    // seeded default service has no required intake form (bot-bookable).
    await signInViaApi(page, uniquePhone('tgowner'))
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک تایید تلگرام',
        slug: `tg-approve-${Date.now().toString().slice(-6)}`,
        categoryId: 'clinic',
        city: 'تهران',
        isPublic: true,
        requiresApprovalDefault: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business } = await bizRes.json()
    const botSlug: string = business.slug

    // Valid /book + one-time code link + approve + audit event
    const botBookRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 4,
        message: {
          message_id: 4,
          chat: { id: 88001122 },
          text: `/book ${botSlug} ${tgBookDate} 10:00 09123456788`,
        },
      },
    })
    const bookingReply = (await botBookRes.json()).reply
    const telegramBookingId: string = bookingReply.bookingId
    expect(telegramBookingId).toBeTruthy()
    expect(bookingReply.text).toContain('در انتظار تایید')

    const codeRes = await page.request.post('/api/v1/bots/telegram/link')
    expect(codeRes.ok()).toBe(true)
    const { linkCode } = (await codeRes.json()) as { linkCode: string }
    const ownerChatId = 77009911 + Math.floor(Math.random() * 1000)

    const linkRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 5,
        message: {
          message_id: 5,
          chat: { id: ownerChatId },
          text: `/link ${linkCode}`,
        },
      },
    })
    expect((await linkRes.json()).reply.text).toContain('با موفقیت به تلگرام متصل شد')

    const approveRes = await page.request.post('/api/v1/bots/telegram/webhook', {
      headers: tgHeaders,
      data: {
        update_id: baseUpdateId + 6,
        callback_query: {
          id: `cb-owner-approve-${baseUpdateId}`,
          from: { id: ownerChatId },
          message: { chat: { id: ownerChatId } },
          data: `approve:${telegramBookingId}`,
        },
      },
    })
    expect((await approveRes.json()).reply.text).toContain('تایید و قطعی شد')

    const auditJson = await (
      await page.request.get(`/api/v1/audit-logs?businessId=${business.id}`)
    ).json()
    expect(
      auditJson.logs.some(
        (l: { action: string; entityId: string | null }) =>
          l.action === 'BOOKING_APPROVED_TELEGRAM' && l.entityId === telegramBookingId,
      ),
    ).toBe(true)

    await page.request.delete('/api/v1/bots/telegram/link')
  })

  test('P4-2a: Instagram DM Bot rejects invalid verify token and fails closed when unconfigured', async ({
    page,
  }) => {
    const badVerifyRes = await page.request.get(
      '/api/v1/bots/instagram/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=X',
    )
    expect(badVerifyRes.status()).toBe(403)

    if (!process.env.INSTAGRAM_VERIFY_TOKEN?.trim()) {
      const unconfiguredRes = await page.request.get(
        '/api/v1/bots/instagram/webhook?hub.mode=subscribe&hub.verify_token=tt-instagram-verify-dev&hub.challenge=CHALLENGE_OK_99',
      )
      expect(unconfiguredRes.status()).toBe(403)
    }
  })

  test('P4-2b: Instagram DM Bot verifies challenge and deduplicates mid retries when configured', async ({
    page,
  }) => {
    const igToken = process.env.INSTAGRAM_VERIFY_TOKEN?.trim() || ''
    const igAppSecret = process.env.INSTAGRAM_APP_SECRET?.trim() || ''
    test.skip(
      !igToken || !igAppSecret,
      'INSTAGRAM_VERIFY_TOKEN / INSTAGRAM_APP_SECRET not configured in this environment',
    )

    const igDate = pickUniqueOpenYmd(11)
    const verifyRes = await page.request.get(
      `/api/v1/bots/instagram/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(
        igToken,
      )}&hub.challenge=CHALLENGE_OK_99`,
    )
    expect(verifyRes.status()).toBe(200)
    expect(await verifyRes.text()).toBe('CHALLENGE_OK_99')

    const uniqueMid = `ig-mid-${Date.now()}`
    const payload = {
      object: 'instagram',
      entry: [
        {
          id: 'ig-page-1',
          messaging: [
            {
              sender: { id: 'ig-user-102' },
              message: {
                mid: uniqueMid,
                text: `رزرو barbershop-farsi ${igDate} 10:00 09124445566`,
              },
            },
          ],
        },
      ],
    }
    // Unsigned webhook must be rejected with 403 when INSTAGRAM_APP_SECRET is configured
    const unsignedRes = await page.request.post('/api/v1/bots/instagram/webhook', {
      data: payload,
    })
    expect(unsignedRes.status()).toBe(403)

    // Signed webhook payload (Meta x-hub-signature-256 HMAC-SHA256 of raw body)
    const rawBody = JSON.stringify(payload)
    const igHeaders = {
      'content-type': 'application/json',
      'x-hub-signature-256': `sha256=${crypto
        .createHmac('sha256', igAppSecret)
        .update(rawBody)
        .digest('hex')}`,
    }
    const dmRes = await page.request.post('/api/v1/bots/instagram/webhook', {
      headers: igHeaders,
      data: rawBody,
    })
    expect(dmRes.ok()).toBe(true)
    expect((await dmRes.json()).replies).toHaveLength(1)

    // Duplicate mid retry must be ignored (0 replies)
    const dmRetryRes = await page.request.post('/api/v1/bots/instagram/webhook', {
      headers: igHeaders,
      data: rawBody,
    })
    expect(dmRetryRes.ok()).toBe(true)
    expect((await dmRetryRes.json()).replies).toHaveLength(0)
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

    // Confirm client endTime tampering (1-minute booking for 30-min service) is rejected with 400
    const tamperRes = await page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'تلاش دستکاری مدت',
        attendeePhone: '09120001199',
        startTime: '2027-03-11T07:30:00.000Z',
        endTime: '2027-03-11T07:31:00.000Z',
        paymentMethod: 'CASH',
        sourceChannel: 'WEB',
      },
    })
    expect(tamperRes.status()).toBe(400)

    // Staggered overlapping booking race: 10:00 and 10:15 for same 1-staff 30-min service
    const staggerA = page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'مشتری هم‌پوشان ۱',
        attendeePhone: '09120001181',
        startTime: '2027-03-14T06:30:00.000Z', // 10:00 Tehran (Sunday)
        paymentMethod: 'CASH',
        sourceChannel: 'WEB',
      },
    })
    const staggerB = page.request.post('/api/bookings', {
      data: {
        eventTypeId: service.id,
        attendeeName: 'مشتری هم‌پوشان ۲',
        attendeePhone: '09120001182',
        startTime: '2027-03-14T06:45:00.000Z', // 10:15 Tehran (Sunday)
        paymentMethod: 'CASH',
        sourceChannel: 'WEB',
      },
    })
    const staggerStatuses = (await Promise.all([staggerA, staggerB])).map((r) => r.status())
    expect(staggerStatuses.filter((s) => s === 200)).toHaveLength(1)
    expect(staggerStatuses.filter((s) => s === 409)).toHaveLength(1)

    // Confirm database/store holds strictly 2 bookings (1 from exact race + 1 from staggered race)
    const listRes = await page.request.get(`/api/bookings?businessId=${business.id}`)
    expect(listRes.ok()).toBe(true)
    const listJson = await listRes.json()
    expect(listJson.bookings).toHaveLength(2)
  })
})
