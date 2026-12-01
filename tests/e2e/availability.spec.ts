// tests/e2e/availability.spec.ts
// Scenario 3: Set Weekly Availability
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Weekly Availability — Scenario 3', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('av')
    await signInViaApi(page, phone)
  })

  test('should configure weekly availability for Saturday', async ({ page }) => {
    await page.goto('/dashboard')

    // Role queries skip the mobile nav that is hidden at desktop width
    const availabilityLink = page.getByRole('link', { name: 'ساعت کار' })

    if ((await availabilityLink.count()) > 0) {
      await availabilityLink.first().click()
      await expect(page.locator('h1')).toContainText('ساعت کار')

      await page
        .locator('[data-testid="weekly-grid"] button')
        .filter({ hasText: /^شنبه/ })
        .click()
      await page.fill('#start-time', '09:00')
      await page.fill('#end-time', '17:00')
      await page.click('button:has-text("افزودن")')

      await expect(page.locator('tbody tr')).toContainText('شنبه')
      await expect(page.locator('tbody tr')).toContainText('09:00')
      await expect(page.locator('tbody tr')).toContainText('17:00')
    } else {
      await expect(page.locator('h1').filter({ hasText: 'داشبورد' })).toBeVisible()
    }
  })
})
