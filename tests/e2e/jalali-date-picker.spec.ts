// tests/e2e/jalali-date-picker.spec.ts
import { test, expect } from '@playwright/test'

test.describe('Jalali Date Picker', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/book/demo')
    await page.click('[data-testid="event-consultation"]')
  })

  test('should display Jalali date in correct format (1405/08/06)', async ({
    page,
  }) => {
    await page.fill('[data-testid="jalali-date-input"]', '2026-10-28')

    const display = page.locator('[data-testid="jalali-date-display"]')
    await expect(display).toContainText('1405/08/06')
    await expect(display).toContainText('آبان')
  })

  test('should render interactive Jalali calendar grid and allow clicking a day cell', async ({
    page,
  }) => {
    await expect(page.locator('[data-testid="jalali-calendar-grid"]')).toBeVisible()
    await expect(page.locator('[data-testid="jalali-month-header"]')).toBeVisible()

    // Navigate directly to Aban 1405, then click day 6 interactively
    await page.fill('[data-testid="jalali-date-input"]', '1405/08/01')
    await expect(page.locator('[data-testid="jalali-month-header"]')).toContainText('آبان')

    await page.click('[data-testid="jalali-day-1405/08/06"]')
    const display = page.locator('[data-testid="jalali-date-display"]')
    await expect(display).toContainText('1405/08/06')

    // Navigate next and previous month
    await page.click('[data-testid="jalali-next-month"]')
    await expect(page.locator('[data-testid="jalali-month-header"]')).toContainText('آذر')
    await page.click('[data-testid="jalali-prev-month"]')
    await expect(page.locator('[data-testid="jalali-month-header"]')).toContainText('آبان')
  })

  test('should accept Jalali date input, pick a time slot, and proceed to attendee step', async ({
    page,
  }) => {
    await page.fill('[data-testid="jalali-date-input"]', '1405/08/06')

    const firstSlot = page.locator('[data-testid="slot-option"]').first()
    await expect(firstSlot).toBeVisible()
    await firstSlot.click()

    await page.click('[data-testid="continue-to-attendee"]')
    await expect(page.locator('[data-testid="attendee-title"]')).toHaveText(
      'اطلاعات مشترک',
    )
  })

  test('should use Persian month names in date display', async ({ page }) => {
    await page.fill('[data-testid="jalali-date-input"]', '2026-03-21')

    const display = page.locator('[data-testid="jalali-date-display"]')
    // 2026-03-21 -> Jalali 1405/01/01 -> فروردین
    await expect(display).toContainText('1405/01/01')
    await expect(display).toContainText('فروردین')
  })
})
