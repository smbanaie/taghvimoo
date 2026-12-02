// tests/e2e/p3-mobile-auth-sdk.spec.ts
import { test, expect } from '@playwright/test'
import { createTimeTableClient, TimeTableApiError } from '@time-table/api-client'
import { sendOtpViaApi, TEST_OTP_CODE, uniquePhone } from './auth-helpers'

test.describe('Phase P3-4 — Mobile Rotating Refresh Auth & Shared Typed API SDK', () => {
  test('Issues Bearer access + rotating refresh token, detects reuse, and revokes on logout', async ({
    request,
  }) => {
    const phone = uniquePhone('mob')
    await sendOtpViaApi(phone)

    // 1. Mobile verify-otp issues accessToken + refreshToken without requiring web cookies
    const loginRes = await request.post('/api/auth/verify-otp', {
      data: {
        phoneNumber: phone,
        code: TEST_OTP_CODE,
        clientType: 'MOBILE',
        deviceInfo: 'iOS 18 / Playwright',
        fcmToken: 'fcm-token-demo-123',
      },
    })
    expect(loginRes.ok()).toBe(true)
    const loginJson = await loginRes.json()
    expect(loginJson.tokenType).toBe('Bearer')
    expect(typeof loginJson.accessToken).toBe('string')
    expect(loginJson.refreshToken).toMatch(/^tt_rt_/)
    expect(loginJson.accessTokenExpiresIn).toBe(900)

    // 2. Bearer token authenticates /api/v1/auth/me cleanly
    const meRes = await request.get('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${loginJson.accessToken}` },
    })
    expect(meRes.ok()).toBe(true)
    const meJson = await meRes.json()
    expect(meJson.user.id).toBe(loginJson.user.id)

    // 3. Rotate refresh token -> issues new pair and invalidates old refresh token
    const refreshRes = await request.post('/api/v1/auth/refresh', {
      data: { refreshToken: loginJson.refreshToken },
    })
    expect(refreshRes.ok()).toBe(true)
    const refreshJson = await refreshRes.json()
    expect(refreshJson.refreshToken).toMatch(/^tt_rt_/)
    expect(refreshJson.refreshToken).not.toBe(loginJson.refreshToken)

    // 4. Reuse detection: replaying the already-rotated old token returns 401 and revokes the descendant too
    const replayRes = await request.post('/api/v1/auth/refresh', {
      data: { refreshToken: loginJson.refreshToken },
    })
    expect(replayRes.status()).toBe(401)
    const replayJson = await replayRes.json()
    expect(replayJson.code).toBe('REFRESH_TOKEN_REUSE_DETECTED')

    const descendantRes = await request.post('/api/v1/auth/refresh', {
      data: { refreshToken: refreshJson.refreshToken },
    })
    expect(descendantRes.status()).toBe(401)

    // 5. Re-login and revoke via /api/v1/auth/logout
    await sendOtpViaApi(phone)
    const relogin = await (
      await request.post('/api/auth/verify-otp', {
        data: { phoneNumber: phone, code: TEST_OTP_CODE, clientType: 'MOBILE' },
      })
    ).json()

    const logoutRes = await request.post('/api/v1/auth/logout', {
      headers: { Authorization: `Bearer ${relogin.accessToken}` },
      data: { refreshToken: relogin.refreshToken },
    })
    expect(logoutRes.ok()).toBe(true)

    const afterLogout = await request.post('/api/v1/auth/refresh', {
      data: { refreshToken: relogin.refreshToken },
    })
    expect(afterLogout.status()).toBe(401)
  })

  test('TimeTableApiClient handles OTP sign-in, authenticated calls, and automatic single-flight 401 refresh', async () => {
    const phone = uniquePhone('sdk')
    const client = createTimeTableClient({
      baseUrl: 'http://127.0.0.1:3000',
      clientType: 'MOBILE',
      deviceInfo: 'Android 15 / SDK Test',
    })

    const otp = await client.auth.sendOtp({ phoneNumber: phone })
    expect(otp.success).toBe(true)

    const verified = await client.auth.verifyOtp({
      phoneNumber: phone,
      code: TEST_OTP_CODE,
    })
    expect(verified.refreshToken).toMatch(/^tt_rt_/)

    // Corrupt only the accessToken so /api/v1/auth/me returns 401 and triggers single-flight refresh + retry
    const current = await client.getTokens()
    expect(current).not.toBeNull()
    await client.setTokens({
      ...current!,
      accessToken: 'expired.invalid.jwt',
    })

    const [me1, me2, businessesRes] = await Promise.all([
      client.auth.me(),
      client.auth.me(),
      client.businesses.list(),
    ])
    expect(me1.user.id).toBe(verified.user.id)
    expect(me2.user.id).toBe(verified.user.id)
    expect(Array.isArray(businessesRes.businesses)).toBe(true)

    const rotated = await client.getTokens()
    expect(rotated?.refreshToken).not.toBe(current?.refreshToken)

    await client.auth.logout()
    await expect(client.auth.me()).rejects.toBeInstanceOf(TimeTableApiError)
  })
})
