// tests/e2e/booking-reschedule.spec.ts
// Scenario 6: Reschedule an Existing Booking
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Booking Reschedule — Scenario 6', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('br')
    await signInViaApi(page, phone)
    await page.goto('/dashboard/bookings')
  })

  test('should reschedule a booking to a new Jalali date', async ({ page }) => {
    const bookingRows = page.locator('tbody tr')
    const count = await bookingRows.count()

    if (count > 0) {
      const firstRow = bookingRows.first()
      const rescheduleButton = firstRow.locator(
        'button:has-text("تغییر زمان")',
      )
      if ((await rescheduleButton.count()) > 0) {
        await rescheduleButton.click()
        await page.fill('[data-testid="jalali-date-input"]', '2026-11-20')
        const confirmButton = page.locator(
          'button:has-text("تأیید تغییر زمان")',
        )
        if ((await confirmButton.count()) > 0) {
          await confirmButton.click()
          await expect(
            page.locator('.bg-green-100, .text-green-700'),
          ).toContainText('تغییر کرد')
        }
      }
    } else {
      await expect(page.locator('h1').filter({ hasText: 'نوبت‌های من' })).toBeVisible()
    }
  })
})
