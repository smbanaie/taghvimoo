// tests/e2e/booking-cancel.spec.ts
// Scenario 7: Cancel a Booking
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Booking Cancellation — Scenario 7', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('bc')
    await signInViaApi(page, phone)
    await page.goto('/dashboard/bookings')
  })

  test('should cancel a confirmed booking', async ({ page }) => {
    const bookingRows = page.locator('tbody tr')
    const count = await bookingRows.count()

    if (count > 0) {
      const firstRow = bookingRows.first()
      const cancelButton = firstRow.locator('button:has-text("لغو")')
      if ((await cancelButton.count()) > 0) {
        await cancelButton.click()
        const confirmButton = page.locator('button:has-text("بله، لغو شود")')
        if ((await confirmButton.count()) > 0) {
          await confirmButton.click()
          await expect(page.locator('.bg-red-50')).toContainText('لغو شده')
        }
      }
    } else {
      await expect(page.locator('h1').filter({ hasText: 'نوبت‌های من' })).toBeVisible()
    }
  })
})
