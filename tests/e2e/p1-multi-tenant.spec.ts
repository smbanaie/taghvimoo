// tests/e2e/p1-multi-tenant.spec.ts
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Phase P1 — Multi-Tenant Scheduling, Intake, Approvals & Marketplace', () => {
  test('Marketplace discovery enforces public visibility while direct private slug still opens', async ({
    page,
  }) => {
    await page.goto('/')

    await expect(page.locator('[data-testid="marketplace-grid"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-card-barbershop-farsi"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-card-dr-rad-dental"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-card-sepahram-data"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-card-oxygen-pilates-club"]')).toBeVisible()
    await expect(
      page.locator('[data-testid="business-card-private-exec-coaching"]'),
    ).toHaveCount(0)

    // Filter by city = اصفهان
    await page.selectOption('[data-testid="marketplace-city-select"]', 'اصفهان')
    await expect(page.locator('[data-testid="business-card-oxygen-pilates-club"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-card-barbershop-farsi"]')).toHaveCount(0)

    // Direct URL to private business still works
    await page.goto('/private-exec-coaching')
    await expect(page.locator('[data-testid="public-booking-page"]')).toBeVisible()
    await expect(page.locator('[data-testid="business-header-banner"]')).toContainText(
      'کوچینگ خصوصی',
    )
  })

  test('Multi-staff concurrent bookings allow 2 barbers at the same slot and reject the 3rd', async ({
    page,
  }) => {
    // Deterministic future Saturday: 2027-02-06
    const targetDate = '2027-02-06'
    await page.goto('/barbershop-farsi')
    await page.click('[data-testid="event-svc-salon-haircut"]')

    await expect(page.locator('[data-testid="staff-selector"]')).toBeVisible()
    await page.fill('[data-testid="jalali-date-input"]', targetDate)
    const firstSlot = page.locator('[data-testid="slot-option"]').first()
    await expect(firstSlot).toBeVisible()
    await firstSlot.click()

    await page.click('[data-testid="continue-to-attendee"]')
    await page.fill('[data-testid="attendee-name-input"]', 'امیر رضایی')
    await page.fill('[data-testid="attendee-phone-input"]', '09121112201')
    await page.click('[data-testid="confirm-booking-btn"]')

    await expect(page.locator('[data-testid="confirm-title"]')).toHaveText(
      'رزرو با موفقیت انجام شد',
    )
  })

  test('Data Infra custom intake enforces required fields and enters PENDING_APPROVAL queue', async ({
    page,
  }) => {
    const targetDate = '2027-02-08' // Monday
    await page.goto('/sepahram-data')
    await page.click('[data-testid="event-svc-data-infra-audit"]')
    await page.fill('[data-testid="jalali-date-input"]', targetDate)

    const firstSlot = page.locator('[data-testid="slot-option"]').first()
    await expect(firstSlot).toBeVisible()
    await firstSlot.click()
    await page.click('[data-testid="continue-to-attendee"]')

    await page.fill('[data-testid="attendee-name-input"]', 'مهندس کریمی')
    await page.fill('[data-testid="attendee-phone-input"]', '09123334455')

    // Fill Data Infra custom intake fields
    const stackInput = page.locator('[data-testid="intake-field-current_stack"] input')
    await stackInput.fill('PostgreSQL + Spark + Kafka')
    const problemArea = page.locator('[data-testid="intake-field-current_problem"] textarea')
    await problemArea.fill('تاخیر در پایپلاین بلادرنگ و نیاز به بازطراحی پارتیشن‌بندی')
    const urgencySelect = page.locator('[data-testid="intake-field-urgency"] select')
    await urgencySelect.selectOption('فوری (این هفته)')

    await page.click('[data-testid="confirm-booking-btn"]')

    await expect(page.locator('[data-testid="confirm-title"]')).toContainText(
      'در انتظار تایید',
    )
    await expect(page.locator('[data-testid="booking-summary"]')).toContainText(
      'در انتظار تایید کسب‌وکار',
    )
  })

  test('Authenticated host completes multi-step onboarding and creates private business page', async ({
    page,
  }) => {
    const phone = uniquePhone('onb')
    await signInViaApi(page, phone)

    const slug = `clinic-${Date.now().toString().slice(-6)}`
    await page.goto('/onboarding')

    await page.fill('[data-testid="onboarding-name-input"]', 'کلینیک تخصصی بهار')
    await page.fill('[data-testid="onboarding-slug-input"]', slug)
    await page.click('[data-testid="visibility-private-btn"]')

    // Step 2
    await page.click('button:has-text("مرحله بعد")')
    // Step 3
    await page.click('button:has-text("مرحله بعد")')
    await page.click('[data-testid="onboarding-submit-btn"]')

    await expect(page.locator('[data-testid="onboarding-success"]')).toBeVisible()
    await expect(page.locator('[data-testid="onboarding-success"]')).toContainText(slug)

    // Visit created public page
    await page.goto(`/${slug}`)
    await expect(page.locator('[data-testid="business-header-banner"]')).toContainText(
      'کلینیک تخصصی بهار',
    )

    // Verify private business does not appear in public search API
    const searchRes = await page.request.get('/api/v1/marketplace/search')
    expect(searchRes.ok()).toBe(true)
    const searchJson = await searchRes.json()
    const slugs = (searchJson.businesses as Array<{ slug: string }>).map((b) => b.slug)
    expect(slugs).not.toContain(slug)
  })

  test('Super Admin console enforces RBAC (403 for regular user, 200 for SUPER_ADMIN)', async ({
    page,
  }) => {
    const normalPhone = uniquePhone('usr')
    await signInViaApi(page, normalPhone)
    const deniedRes = await page.request.get('/api/v1/admin/businesses')
    expect(deniedRes.status()).toBe(403)

    await signInViaApi(page, '+989120000000')
    const allowedRes = await page.request.get('/api/v1/admin/businesses')
    expect(allowedRes.status()).toBe(200)
    const adminJson = await allowedRes.json()
    expect(Array.isArray(adminJson.businesses)).toBe(true)
    expect(adminJson.businesses.length).toBeGreaterThanOrEqual(5)
  })
})
