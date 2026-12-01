// tests/e2e/booking.spec.ts
import { test, expect } from '@playwright/test'

test.describe('Public Booking Flow — Persian', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/book/demo')
  })

  test('should display booking page with Persian title', async ({ page }) => {
    await expect(page.locator('[data-testid="booking-title"]')).toHaveText(
      'رزرو نوبت',
    )
    await expect(page.locator('[data-testid="event-section-title"]')).toHaveText(
      'انتخاب خدمت',
    )
  })

  test('should list available event types in Persian', async ({ page }) => {
    await expect(page.locator('[data-testid="event-consultation"]')).toContainText(
      'مشاوره',
    )
    await expect(page.locator('[data-testid="event-followup"]')).toContainText(
      'پیگیری',
    )
  })

  test('should select event type and advance to date selection', async ({
    page,
  }) => {
    await page.click('[data-testid="event-consultation"]')

    await expect(page.locator('[data-testid="date-title"]')).toHaveText(
      'انتخاب تاریخ و زمان',
    )
    await expect(page.locator('[data-testid="booking-jalali-picker"]')).toBeVisible()
  })

  test('should display Jalali date in correct format (1405/08/06)', async ({
    page,
  }) => {
    await page.click('[data-testid="event-consultation"]')

    // Set today's date (2026-10-28 → Jalali 1405/08/06)
    await page.fill('[data-testid="jalali-date-input"]', '2026-10-28')

    const display = page.locator('[data-testid="jalali-date-display"]')
    await expect(display).toContainText('1405/08/06')
    await expect(display).toContainText('آبان')
  })

  test('should complete full booking flow: event → date → attendee → confirm', async ({
    page,
  }) => {
    // Step 1: Select event
    await page.click('[data-testid="event-consultation"]')
    await expect(page.locator('[data-testid="date-title"]')).toHaveText(
      'انتخاب تاریخ و زمان',
    )

    // Step 2: Select date (a fresh day per run so re-runs don't hit the
    // same slot, which the API correctly rejects as already booked)
    const dayOffset = Math.floor(Math.random() * 300) + 30
    const bookingDate = new Date(Date.UTC(2027, 0, 1) + dayOffset * 86400000)
      .toISOString()
      .slice(0, 10)
    await page.fill('[data-testid="jalali-date-input"]', bookingDate)
    await page.click('[data-testid="continue-to-attendee"]')
    await expect(page.locator('[data-testid="attendee-title"]')).toHaveText(
      'اطلاعات مشترک',
    )

    // Step 3: Fill attendee info
    await page.fill('[data-testid="attendee-name-input"]', 'احمد احمدی')
    await page.fill('[data-testid="attendee-phone-input"]', '۰۹۱۲۳۴۵۶۷۸۹')
    await page.click('[data-testid="confirm-booking-btn"]')

    // Step 4: Confirmation
    await expect(page.locator('[data-testid="confirm-title"]')).toHaveText(
      'تأیید رزرو',
    )
    await expect(page.locator('[data-testid="booking-summary"]')).toContainText(
      'احمد احمدی',
    )
    await expect(page.locator('[data-testid="booking-summary"]')).toContainText(
      '۰۹۱۲۳۴۵۶۷۸۹',
    )
  })

  test('should show RTL layout on booking page', async ({ page }) => {
    const html = page.locator('html')
    await expect(html).toHaveAttribute('dir', 'rtl')

    // Buttons should be right-aligned
    const eventBtn = page.locator('[data-testid="event-consultation"]')
    await expect(eventBtn).toHaveClass(/text-right/)
  })
})
