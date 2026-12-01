// tests/e2e/dashboard.spec.ts
// Scenario 8: View Dashboard with Upcoming Bookings
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Dashboard — Scenario 8', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('db')
    await signInViaApi(page, phone)
  })

  test('should display dashboard with booking stats and Jalali dates', async ({
    page,
  }) => {
    await page.goto('/dashboard')

    // Check welcome message
    await expect(page.locator('h1').filter({ hasText: 'داشبورد' })).toBeVisible()

    // Check statistic cards exist
    await expect(page.locator('text=نوبت‌های آینده')).toBeVisible()
    await expect(page.locator('text=نوبت‌های لغو شده')).toBeVisible()
    await expect(page.locator('text=انواع رویداد فعال')).toBeVisible()

    // Check bookings table if it has data
    const bookingsTable = page.locator('table')
    if ((await bookingsTable.count()) > 0) {
      const tbodyText = await page.locator('tbody').textContent()
      if (tbodyText && !tbodyText.includes('هیچ نوبتی')) {
        // Jalali date rendered with Persian digits, e.g. ۱۴۰۵/۰۸/۰۶
        await expect(page.locator('tbody')).toContainText(
          /[۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/,
        )
      }
    }
  })
})
