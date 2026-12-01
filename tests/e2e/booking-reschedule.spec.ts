// tests/e2e/booking-reschedule.spec.ts
// Scenario 6: Reschedule an Existing Booking
import { test, expect } from '@playwright/test'
import { seedServiceAndBookingViaApi, signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Booking Reschedule — Scenario 6', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('br')
    await signInViaApi(page, phone)
    await seedServiceAndBookingViaApi(page, {
      attendeeName: 'رضا مرادی',
      startTimeIso: '2026-10-28T06:30:00.000Z', // 1405/08/06
    })
    await page.goto('/dashboard/bookings')
  })

  test('should reschedule a booking to a new Jalali date and persist across reload', async ({
    page,
  }) => {
    const firstRow = page.locator('tbody tr').first()
    await expect(firstRow).toContainText('رضا مرادی')

    await firstRow.locator('button:has-text("تغییر زمان")').click()
    await expect(page.locator('[data-testid="reschedule-panel"]')).toBeVisible()

    // Reschedule to 2026-11-21 (1405/08/30)
    await page.fill('[data-testid="jalali-date-input"]', '2026-11-21')
    await page.fill('#reschedule-time-input', '11:30')
    await page.click('button:has-text("تأیید تغییر زمان")')

    await expect(page.locator('[data-testid="bookings-success"]')).toContainText(
      'تغییر کرد',
    )
    await expect(page.locator('tbody tr').first()).toContainText('۱۴۰۵/۰۸/۳۰')

    // Confirm persistence across reload
    await page.reload()
    await expect(page.locator('tbody tr').first()).toContainText('۱۴۰۵/۰۸/۳۰')
  })
})
