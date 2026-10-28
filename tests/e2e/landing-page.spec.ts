// tests/e2e/landing-page.spec.ts
import { test, expect } from '@playwright/test'

test.describe('Landing Page — Persian RTL', () => {
  test('should load with Persian title and RTL direction', async ({ page }) => {
    await page.goto('/')

    // Check page title
    await expect(page).toHaveTitle(/time-table\.ir/)

    // Check RTL direction on html element
    const html = page.locator('html')
    await expect(html).toHaveAttribute('dir', 'rtl')
    await expect(html).toHaveAttribute('lang', 'fa')

    // Check site title in Persian context
    await expect(page.locator('[data-testid="site-title"]')).toHaveText(
      'time-table.ir',
    )

    // Check Persian description
    await expect(page.locator('[data-testid="site-description"]')).toContainText(
      'پلتفرم زمان‌بندی و رزرو نوبت',
    )
  })

  test('should display Persian feature list with RTL layout', async ({ page }) => {
    await page.goto('/')

    const features = page.locator('[data-testid="features-card"]')
    await expect(features).toBeVisible()

    // Check Persian feature items
    await expect(
      page.locator('[data-testid="feature-rtl"]')
    ).toContainText('رابط کاربری فارسی و راست به چپ (RTL)')
    await expect(
      page.locator('[data-testid="feature-jalali"]')
    ).toContainText('تقویم Jalali برای نمایش و ورودی تاریخ')
    await expect(
      page.locator('[data-testid="feature-sms-otp"]')
    ).toContainText('احراز هویت با شماره همراه و OTP پیامکی')
  })

  test('should have Vazirmatn font configured for Persian text', async ({
    page,
  }) => {
    await page.goto('/')

    const fontVar = await page.evaluate(() => {
      return getComputedStyle(document.documentElement).getPropertyValue(
        '--font-vazirmatn',
      )
    })
    expect(fontVar.trim()).toBeTruthy()
  })

  test('should navigate to booking page from demo button', async ({ page }) => {
    await page.goto('/')

    await page.click('[data-testid="book-demo-btn"]')
    await expect(page).toHaveURL(/.*\/book\/demo/)
  })
})
