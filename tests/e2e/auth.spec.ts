// tests/e2e/auth.spec.ts
import { test, expect } from '@playwright/test'

test.describe('SMS OTP Authentication — Iranian Phone Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/auth')
  })

  test('should display phone login page with Persian labels', async ({ page }) => {
    await expect(page.locator('[data-testid="auth-title"]')).toHaveText(
      'ورstieg با شماره همراه',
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
    await page.fill('[data-testid="phone-input"]', 'invalid')
    await page.click('[data-testid="send-otp-btn"]')

    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'شماره همراه معتبر نیست.',
    )
    // Should stay on phone step
    await expect(page.locator('[data-testid="send-otp-btn"]')).toBeVisible()
  })

  test('should accept valid Iranian mobile number and advance to OTP step', async ({
    page,
  }) => {
    await page.fill('[data-testid="phone-input"]', '۰۹۱۲۳۴۵۶۷۸۹')
    await page.click('[data-testid="send-otp-btn"]')

    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'کد تایید ارسال شد.',
    )
    await expect(page.locator('[data-testid="otp-label"]')).toHaveText(
      'کد تایید ۶ رقمی',
    )
    await expect(page.locator('[data-testid="verify-otp-btn"]')).toHaveText(
      'تایید و ورود',
    )
  })

  test('should reject wrong OTP with error message', async ({ page }) => {
    // First send OTP
    await page.fill('[data-testid="phone-input"]', '۰۹۱۲۳۴۵۶۷۸۹')
    await page.click('[data-testid="send-otp-btn"]')

    // Then enter wrong OTP
    await page.fill('[data-testid="otp-input"]', '۰۰۰۰۰۰')
    await page.click('[data-testid="verify-otp-btn"]')

    // Either "invalid code" or "OTP not found/expired" is a valid rejection
    await expect(page.locator('[data-testid="auth-message"]')).toContainText(
      'کد تایید',
    )
    await expect(page.locator('[data-testid="auth-message"]')).toHaveClass(
      /bg-red-100/,
    )
  })
})
