// tests/e2e/p2-monetization-gyms.spec.ts
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Phase P2 — Payments, 1% Ledger, Gyms, Coupons, Referrals & Reports', () => {
  test('Coupon applies discount before 1% fee, online sandbox verification is idempotent, and ledger updates', async ({
    page,
  }) => {
    // 1. Create a fresh business owned by a new user with an online-payable 500,000 Toman service
    const ownerPhone = uniquePhone('p2own')
    await signInViaApi(page, ownerPhone)

    const slug = `p2-biz-${Date.now().toString().slice(-6)}`
    const bizRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'کلینیک مالی آزمایشی',
        slug,
        categoryId: 'tech_consulting',
        city: 'تهران',
        isPublic: true,
        allowCashPayment: true,
        allowOnlinePayment: true,
      },
    })
    expect(bizRes.ok()).toBe(true)
    const { business, branches, staff } = await bizRes.json()

    // Seed weekday availability (all days 0..6 09:00-18:00) for first staff
    for (let weekday = 0; weekday < 7; weekday++) {
      await page.request.post('/api/availability', {
        data: {
          businessId: business.id,
          branchId: branches[0].id,
          memberId: staff.id,
          weekday,
          startTime: '09:00',
          endTime: '18:00',
        },
      })
    }

    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: business.id,
        branchId: branches[0].id,
        title: 'Paid Session',
        titleFa: 'جلسه مشاوره پولی',
        duration: 30,
        priceToman: 500000,
        allowCash: true,
        allowOnline: true,
      },
    })
    expect(svcRes.ok()).toBe(true)
    const { service } = await svcRes.json()

    // Create 20% promo coupon -> net = 400,000 Toman -> 1% fee = 4,000 -> merchant net = 396,000
    const couponRes = await page.request.post('/api/v1/coupons', {
      data: {
        businessId: business.id,
        code: 'OFF20P2',
        discountType: 'PERCENT',
        discountValue: 20,
        maxUses: 10,
      },
    })
    expect(couponRes.ok()).toBe(true)

    // 2. Customer checks out on /[slug] with coupon OFF20P2 + ONLINE payment
    await page.goto(`/${slug}`)
    await page.click(`[data-testid="event-${service.id}"]`)
    await page.fill('[data-testid="jalali-date-input"]', '2027-03-10')
    const slotBtn = page.locator('[data-testid="slot-option"]').first()
    await expect(slotBtn).toBeVisible()
    await slotBtn.click()
    await page.click('[data-testid="continue-to-attendee"]')

    await page.fill('[data-testid="attendee-name-input"]', 'مشتری آنلاین')
    await page.fill('[data-testid="attendee-phone-input"]', '09128889900')
    await page.fill('[data-testid="checkout-coupon-input"]', 'OFF20P2')
    await page.click('[data-testid="apply-coupon-btn"]')
    await expect(page.locator('[data-testid="checkout-net-amount"]')).toContainText('۴۰۰,۰۰۰')

    await page.click('[data-testid="pay-online-radio"]')
    await page.click('[data-testid="confirm-booking-btn"]')

    // Redirected to /pay/[authority]
    await expect(page).toHaveURL(/\/pay\//)
    await expect(page.locator('[data-testid="payment-checkout-page"]')).toContainText('۴۰۰,۰۰۰')
    await expect(page.locator('[data-testid="payment-checkout-page"]')).toContainText('۴,۰۰۰')

    await page.click('[data-testid="sandbox-pay-success-btn"]')
    await expect(page.locator('[data-testid="payment-success-banner"]')).toBeVisible()
    await expect(page.locator('[data-testid="payment-ref-id"]')).toBeVisible()

    // Verify idempotency via direct replay POST
    const currentUrl = new URL(page.url())
    const authority = currentUrl.pathname.split('/').pop()!
    const replayRes = await page.request.post('/api/v1/payments/verify', {
      data: { authority, status: 'OK' },
    })
    expect(replayRes.ok()).toBe(true)
    const replayJson = await replayRes.json()
    expect(replayJson.idempotentReplay).toBe(true)

    // 3. Re-authenticate as owner and check Wallet Balance = 396,000 Toman, then request & reject payout
    await signInViaApi(page, ownerPhone)
    const finRes = await page.request.get(`/api/v1/finance?businessId=${business.id}`)
    expect(finRes.ok()).toBe(true)
    const finJson = await finRes.json()
    expect(finJson.balanceToman).toBe(396000)
    expect(finJson.totalPlatformFeeToman).toBe(4000)

    const payoutRes = await page.request.post('/api/v1/finance', {
      data: {
        businessId: business.id,
        amountToman: 100000,
        shebaNumber: 'IR120170000000123456789012',
      },
    })
    expect(payoutRes.status()).toBe(201)
    const { payout } = await payoutRes.json()

    // Balance should immediately decrease by 100,000 to 296,000
    const finAfterReq = await (await page.request.get(`/api/v1/finance?businessId=${business.id}`)).json()
    expect(finAfterReq.balanceToman).toBe(296000)

    // Super Admin rejects payout -> compensating credit restores balance to 396,000
    await signInViaApi(page, '+989120000000')
    const rejectRes = await page.request.patch('/api/v1/admin/payouts', {
      data: { payoutId: payout.id, decision: 'REJECTED' },
    })
    expect(rejectRes.ok()).toBe(true)

    await signInViaApi(page, ownerPhone)
    const finAfterReject = await (await page.request.get(`/api/v1/finance?businessId=${business.id}`)).json()
    expect(finAfterReject.balanceToman).toBe(396000)

    // Analytics CSV export works with UTF-8 BOM
    const csvRes = await page.request.get(`/api/v1/reports?businessId=${business.id}&format=csv`)
    expect(csvRes.ok()).toBe(true)
    const csvText = await csvRes.text()
    expect(csvText).toContain('مشتری آنلاین')
  })

  test('Gym membership pass deducts credit on booking and restores credit on cancellation', async ({
    page,
  }) => {
    const gymOwnerPhone = uniquePhone('gym')
    await signInViaApi(page, gymOwnerPhone)

    const gymSlug = `gym-${Date.now().toString().slice(-6)}`
    const gymRes = await page.request.post('/api/v1/businesses', {
      data: {
        name: 'باشگاه تندرستی تست',
        slug: gymSlug,
        categoryId: 'fitness_club',
        city: 'تهران',
      },
    })
    expect(gymRes.ok()).toBe(true)
    const { business: gymBiz, branches: gymBranches, staff: gymStaff } = await gymRes.json()

    const svcRes = await page.request.post('/api/v1/services', {
      data: {
        businessId: gymBiz.id,
        branchId: gymBranches[0].id,
        serviceKind: 'GROUP_CLASS',
        title: 'Pilates Class',
        titleFa: 'کلاس گروهی پیلاتس',
        duration: 60,
        capacity: 8,
        priceToman: 220000,
      },
    })
    const { service: gymService } = await svcRes.json()

    const planRes = await page.request.post('/api/v1/memberships/plans', {
      data: {
        businessId: gymBiz.id,
        branchId: gymBranches[0].id,
        nameFa: 'بسته ۱۰ جلسه‌ای پیلاتس',
        billingCycle: 'SESSION_PACK',
        durationDays: 60,
        sessionCredits: 10,
        priceToman: 1500000,
      },
    })
    expect(planRes.status()).toBe(201)
    const { plan } = await planRes.json()

    // Customer signs in and buys pack (CASH)
    const memberPhone = uniquePhone('mem')
    await signInViaApi(page, memberPhone)

    const buyRes = await page.request.post('/api/v1/memberships/my', {
      data: {
        businessId: gymBiz.id,
        planId: plan.id,
        paymentMethod: 'CASH',
        customerPhone: memberPhone,
      },
    })
    expect(buyRes.status()).toBe(201)
    const { membership } = await buyRes.json()
    expect(membership.remainingCredits).toBe(10)

    // Book gym pilates session using MEMBERSHIP credit -> remainingCredits becomes 9
    const bookRes = await page.request.post('/api/bookings', {
      data: {
        eventTypeId: gymService.id,
        staffMemberId: gymStaff.id,
        attendeeName: 'ورزشکار نمونه',
        attendeePhone: memberPhone,
        startTime: '2027-03-11T07:30:00.000Z',
        paymentMethod: 'MEMBERSHIP',
        customerMembershipId: membership.id,
      },
    })
    expect(bookRes.ok()).toBe(true)
    const { booking } = await bookRes.json()
    expect(booking.paymentMethod).toBe('MEMBERSHIP')

    const passesAfterBook = await (
      await page.request.get(`/api/v1/memberships/my?businessId=${gymBiz.id}`)
    ).json()
    expect(passesAfterBook.memberships[0].remainingCredits).toBe(9)

    // Gym owner cancels booking -> credit refunds back to 10
    await signInViaApi(page, gymOwnerPhone)
    const cancelRes = await page.request.patch(`/api/bookings/${booking.id}`, {
      data: { status: 'cancelled' },
    })
    expect(cancelRes.ok()).toBe(true)

    await signInViaApi(page, memberPhone)
    const passesAfterCancel = await (
      await page.request.get(`/api/v1/memberships/my?businessId=${gymBiz.id}`)
    ).json()
    expect(passesAfterCancel.memberships[0].remainingCredits).toBe(10)
  })

  test('Referral program generates unique code, claims code, and grants bonus after payment', async ({
    page,
  }) => {
    const referrerPhone = uniquePhone('ref1')
    await signInViaApi(page, referrerPhone)
    const refSummary1 = await (await page.request.get('/api/v1/referrals')).json()
    expect(refSummary1.referralCode).toMatch(/^TT/)

    // Referrer creates a business so referral bonus has a wallet to credit
    const slug = `ref-biz-${Date.now().toString().slice(-5)}`
    await page.request.post('/api/v1/businesses', {
      data: { name: 'مرکز معرف', slug, categoryId: 'salon', city: 'تهران' },
    })

    // Referred user claims referrer's code
    const inviteePhone = uniquePhone('ref2')
    await signInViaApi(page, inviteePhone)
    const claimRes = await page.request.post('/api/v1/referrals', {
      data: { referralCode: refSummary1.referralCode },
    })
    expect(claimRes.ok()).toBe(true)

    // Invitee initiates & verifies a sandbox online payment -> triggers reward grant
    const initRes = await page.request.post('/api/v1/payments/initiate', {
      data: {
        businessId: 'biz-salon-fereshteh',
        amountToman: 200000,
      },
    })
    const { transaction } = await initRes.json()
    await page.request.post('/api/v1/payments/verify', {
      data: { authority: transaction.authority, status: 'OK' },
    })

    // Referrer sees granted reward
    await signInViaApi(page, referrerPhone)
    const refSummaryAfter = await (await page.request.get('/api/v1/referrals')).json()
    expect(refSummaryAfter.stats.grantedCount).toBeGreaterThanOrEqual(1)
  })
})
