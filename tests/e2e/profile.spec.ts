// tests/e2e/profile.spec.ts
// Scenario 9: Edit Profile (Phone, Timezone, Name)
import { test, expect } from '@playwright/test'
import { signInViaApi, uniquePhone } from './auth-helpers'

test.describe('Profile Management — Scenario 9', () => {
  test.beforeEach(async ({ page }) => {
    const phone = uniquePhone('pf')
    await signInViaApi(page, phone)
    await page.goto('/dashboard/profile')
    await expect(page.locator('h1').filter({ hasText: 'پروفایل' })).toBeVisible()
  })

  test('should edit profile and save changes', async ({ page }) => {
    await expect(page.locator('input[placeholder*="احمد"]')).toBeVisible()
    await expect(page.locator('input[type="tel"]')).toBeVisible()
    await expect(page.locator('select').first()).toBeVisible()

    const nameInput = page.locator('input[placeholder*="احمد"]')
    await nameInput.fill('')
    await nameInput.fill('سارا محمدی')

    const languageSelect = page.locator('select').last()
    await languageSelect.selectOption('en')
    await languageSelect.selectOption('fa')

    await page.click('button:has-text("ذخیره تغییرات")')

    await expect(page.locator('.bg-green-100')).toContainText('ذخیره شد')
  })
})
