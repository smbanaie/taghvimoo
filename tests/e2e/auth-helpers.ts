// tests/e2e/auth-helpers.ts
// Helper functions for authentication tests.
// signUpViaApi uses the UI form flow with fixed OTP code '123456' (dev mode).
// signInViaApi mints a session JWT and installs it directly in the browser context.
import { expect } from '@playwright/test'
import { sign } from 'jsonwebtoken'

const SECRET = process.env.NEXTAUTH_SECRET || 'dev-secret-change-in-production'

const BASE_URL = 'http://localhost:3000'

// Track last send-otp time per phone to avoid the resend cooldown
const lastSendTime = new Map<string, number>()
const RESEND_COOLDOWN = 2 * 1000 // 2 seconds

export const TEST_OTP_CODE = '123456'

export async function sendOtpViaApi(phone: string): Promise<string> {
  const last = lastSendTime.get(phone) ?? 0
  const now = Date.now()
  if (now - last < RESEND_COOLDOWN) {
    await new Promise((r) => setTimeout(r, RESEND_COOLDOWN - (now - last)))
  }

  const res = await fetch(`${BASE_URL}/api/auth/send-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phoneNumber: phone }),
  })

  lastSendTime.set(phone, Date.now())

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`send-otp failed: ${res.status} ${body}`)
  }

  const data = await res.json()
  if (!data.success) {
    throw new Error(`send-otp failed: ${data.error}`)
  }

  return TEST_OTP_CODE
}

export async function signUpViaApi(page: any, phone: string) {
  await page.goto('/auth')

  // Get OTP from API
  await sendOtpViaApi(phone)

  // Fill phone and submit via UI form
  await page.fill('[data-testid="phone-input"]', phone)
  await page.click('[data-testid="send-otp-btn"]')

  // Wait for success message
  await expect(page.locator('[data-testid="auth-message"]')).toContainText(
    'کد تایید ارسال شد.',
  )

  // Fill OTP (fixed code in dev mode)
  await page.fill('[data-testid="otp-input"]', TEST_OTP_CODE)
  await page.click('[data-testid="verify-otp-btn"]')

  // Wait for success
  await expect(page.locator('[data-testid="auth-message"]')).toContainText(
    'ورود با موفقیت انجام شد.',
  )
}

export async function signInViaApi(page: any, phone: string): Promise<string> {
  // Create JWT session token (same SECRET as src/lib/auth/session.ts)
  const token = sign(
    {
      id: 'user_' + phone.replace(/\D/g, ''),
      phoneNumber: phone,
      name: null,
      phoneVerified: true,
      iat: Math.floor(Date.now() / 1000),
    },
    SECRET,
    { expiresIn: '7d' },
  )

  // Install the session cookie for every path on the dev host
  await page.context().addCookies([
    {
      name: 'tt_session',
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ])

  return token
}

// Generate valid Iranian mobile: 0912XXXXXXX (11 Persian digits)
export function uniquePhone(suffix: string): string {
  const num = Math.floor(Math.random() * 9000000) + 1000000
  return `۰۹۱۲${num.toString().padStart(7, '0')}`
}
