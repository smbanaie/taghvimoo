// tests/e2e/event-types.spec.ts
// Scenario 2: Create First Event Type
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Event Types Management — Scenario 2', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('et')
    await signInViaApi(page, phone)
    await page.goto('/dashboard/event-types')
  })

  test('should create a new event type with Persian title and persist across reload', async ({
    page,
  }) => {
    await expect(page.locator('h1').filter({ hasText: 'انواع رویداد' })).toBeVisible()

    await page.click('button:has-text("افزودن نوع رویداد")')

    const titleInputs = page.locator('input[placeholder*="مثال"]')
    await titleInputs.first().fill('مشاوره فنی')
    await titleInputs.nth(1).fill('مشاوره فنی')
    await page.fill('textarea', 'جلسه مشاوره ۳۰ دقیقه‌ای')
    const durationInputs = page.locator('input[type="number"]')
    await durationInputs.first().fill('30')
    await durationInputs.nth(1).fill('60')

    await page.click('button:has-text("ذخیره")')

    const rows = page.locator('tbody tr')
    await expect(rows.last()).toContainText('مشاوره فنی')
    await expect(rows.last()).toContainText('دقیقه')
    await expect(rows.last()).toContainText('فعال')

    await page.reload()
    await expect(page.locator('tbody tr').last()).toContainText('مشاوره فنی')
  })
})
