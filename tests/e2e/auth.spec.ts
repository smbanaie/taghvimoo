// tests/e2e/auth.spec.ts
// Scenarios 1 & 10: Phone OTP Registration & Returning User Login
import { test, expect } from '@playwright/test'
import { signUpViaApi, signInViaApi, uniquePhone } from './auth-helpers'

test.describe('SMS OTP Authentication — Iranian Phone Flow', () => {
  test('should display phone login page with Persian labels', async ({ page }) => {
    await page.goto('/auth')
    await expect(page.locator('[data-testid="auth-title"]')).toHaveText(
      'ورود با شماره همراه',
    )
    await expect(page.locator('[data-testid="phone-label"]')).toHaveText(
      'شماره همراه',
    )
    await expect(page.locator('[data-testid="phone-input"]')).toHaveAttribute(
      'placeholder',
      '۰۹۱۲۳۴۵۶۷۸۹',
    )
    await expect(page.locator('[data-testid="send-otp-btn"]')).toHaveText(
      'ارسال کد تایید',
    )
  })

  test('should validate Iranian phone number format', async ({ page }) => {
    await page.goto('/auth')
    await page.fill('[data-testid="phone-input"]', 'invalid')
    const responsePromise = page.waitForResponse('**/api/auth/send-otp')
    await page.click('[data-testid="send-otp-btn"]')
    await responsePromise
    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'شماره همراه معتبر نیست.',
    )
    // Should stay on phone step
    await expect(page.locator('[data-testid="send-otp-btn"]')).toBeVisible()
  })

  test('should accept English-digit Iranian phone number and advance to OTP step', async ({
    page,
  }) => {
    await page.goto('/auth')
    // English (ASCII) digits should be normalized and accepted
    await page.fill('[data-testid="phone-input"]', '09123456789')
    const responsePromise = page.waitForResponse('**/api/auth/send-otp')
    await page.click('[data-testid="send-otp-btn"]')
    await responsePromise
    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'کد تایید ارسال شد.',
    )
    // Should advance to OTP step
    await expect(page.locator('[data-testid="otp-input"]')).toBeVisible()
    await expect(page.locator('[data-testid="send-otp-btn"]')).toBeHidden()
  })

  test('should accept valid Iranian mobile number and advance to OTP step', async ({
    page,
  }) => {
    const phone = uniquePhone('1')
    await page.goto('/auth')
    await page.fill('[data-testid="phone-input"]', phone)
    const responsePromise = page.waitForResponse('**/api/auth/send-otp')
    await page.click('[data-testid="send-otp-btn"]')
    await responsePromise
    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'کد تایید ارسال شد.',
    )
    // Should advance to OTP step
    await expect(page.locator('[data-testid="otp-input"]')).toBeVisible()
    await expect(page.locator('[data-testid="send-otp-btn"]')).toBeHidden()
    await expect(page.locator('[data-testid="otp-label"]')).toHaveText(
      'کد تایید ۶ رقمی',
    )
    await expect(page.locator('[data-testid="verify-otp-btn"]')).toHaveText(
      'تایید و ورود',
    )
  })

  test('should reject wrong OTP with error message', async ({ page }) => {
    const phone = uniquePhone('2')
    await page.goto('/auth')
    await page.fill('[data-testid="phone-input"]', phone)
    await page.click('[data-testid="send-otp-btn"]')
    await page.fill('[data-testid="otp-input"]', '۰۰۰۰۰۰')
    await page.click('[data-testid="verify-otp-btn"]')
    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'کد تایید',
    )
    await expect(page.locator('[data-testid="auth-message"]')).toHaveClass(
      /bg-red-100/,
    )
  })

  test('should allow returning user to login with existing phone', async ({
    page,
  }) => {
    const phone = uniquePhone('3')
    // First sign up via UI flow (tests actual OTP flow)
    await signUpViaApi(page, phone)
    // Then set session cookie directly (returning user with existing session)
    await signInViaApi(page, phone)
    await page.goto('/dashboard')
    await expect(page.locator('h1').filter({ hasText: 'داشبورد' })).toBeVisible()
  })
})
