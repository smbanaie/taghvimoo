// tests/e2e/booking-cancel.spec.ts
// Scenario 7: Cancel a Booking
import { test, expect } from '@playwright/test'
import { seedServiceAndBookingViaApi, signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Booking Cancellation — Scenario 7', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('bc')
    await signInViaApi(page, phone)
    await seedServiceAndBookingViaApi(page, {
      attendeeName: 'مریم کاظمی',
      startTimeIso: '2026-10-28T07:00:00.000Z',
    })
    await page.goto('/dashboard/bookings')
  })

  test('should cancel a confirmed booking via in-app confirmation and persist', async ({
    page,
  }) => {
    const firstRow = page.locator('tbody tr').first()
    await expect(firstRow).toContainText('مریم کاظمی')

    await firstRow.locator('button:has-text("لغو")').click()
    await expect(page.locator('[data-testid="cancel-confirm-dialog"]')).toBeVisible()

    await page.click('button:has-text("بله، لغو شود")')
    await expect(page.locator('[data-testid="bookings-success"]')).toContainText(
      'لغو شد',
    )
    await expect(page.locator('tbody tr').first()).toContainText('لغو شده')

    await page.reload()
    await expect(page.locator('tbody tr').first()).toContainText('لغو شده')
  })
})
