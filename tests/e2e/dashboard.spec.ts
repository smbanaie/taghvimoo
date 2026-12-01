// tests/e2e/dashboard.spec.ts
// Scenario 8: View Dashboard with Upcoming Bookings
import { test, expect } from '@playwright/test'
import { seedServiceAndBookingViaApi, signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Dashboard — Scenario 8', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('db')
    await signInViaApi(page, phone)
    await seedServiceAndBookingViaApi(page, {
      attendeeName: 'امیر حسینی',
      startTimeIso: '2027-02-10T07:30:00.000Z',
    })
  })

  test('should display dashboard with booking stats and Jalali dates', async ({
    page,
  }) => {
    await page.goto('/dashboard')

    await expect(page.locator('h1').filter({ hasText: 'داشبورد' })).toBeVisible()

    // Check statistic cards exist
    await expect(page.locator('text=نوبت‌های آینده')).toBeVisible()
    await expect(page.locator('text=نوبت‌های لغو شده')).toBeVisible()
    await expect(page.locator('text=انواع رویداد فعال')).toBeVisible()

    // Seeded booking MUST appear with Persian Jalali date
    const tbody = page.locator('tbody')
    await expect(tbody).toContainText('امیر حسینی')
    await expect(tbody).toContainText(/[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/)
  })
})
