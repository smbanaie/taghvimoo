// src/app/api/auth/password-login/route.ts
// POST /api/auth/password-login
// Test-mode username/phone + password login bypassing SMS OTP cleanly.
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
  createSessionToken,
  isSuperAdminPhone,
  setSessionCookie,
} from '@/lib/auth/session'
import { issueRefreshToken } from '@/lib/auth/refresh-tokens'
import { findOrCreateUserByPhoneInMemory } from '@/lib/auth/user-store'
import {
  isTestLoginEnabled,
  verifyTestAccountCredentials,
} from '@/lib/auth/test-accounts'
import { getClientIp, rateLimitAsync } from '@/lib/security/rate-limit'

export const dynamic = 'force-dynamic'

const passwordLoginSchema = z.object({
  identifier: z.string().trim().min(1, 'نام کاربری یا شماره همراه الزامی است.').max(64),
  password: z.string().min(1, 'رمز عبور الزامی است.').max(128),
  clientType: z.enum(['WEB', 'MOBILE']).optional(),
  issueTokens: z.boolean().optional(),
  deviceInfo: z.string().trim().max(200).optional(),
  fcmToken: z.string().trim().max(512).optional(),
})

export async function POST(req: NextRequest) {
  if (!isTestLoginEnabled()) {
    return NextResponse.json(
      { error: 'ورود بدون کد پیامکی فقط در محیط تست فعال است.' },
      { status: 403 },
    )
  }

  try {
    const raw = await req.json().catch(() => null)
    const parsed = passwordLoginSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات ورود نامعتبر است.' },
        { status: 400 },
      )
    }

    const ip = getClientIp(req)
    const rl = await rateLimitAsync(
      `pwlogin:${ip}:${parsed.data.identifier.toLowerCase()}`,
      { windowMs: 60 * 1000, max: 20 },
    )
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'تعداد تلاش‌های ورود بیش از حد مجاز است.' },
        { status: 429 },
      )
    }

    const verified = verifyTestAccountCredentials(
      parsed.data.identifier,
      parsed.data.password,
    )

    if (!verified) {
      return NextResponse.json(
        { error: 'نام کاربری/شماره همراه یا رمز عبور نادرست است.' },
        { status: 401 },
      )
    }

    let user: {
      id: string
      phoneNumber: string
      name: string | null
      phoneVerified: boolean
      timezone: string
      locale: string
      platformRole: 'USER' | 'SUPER_ADMIN'
    }

    if (await isDatabaseReady()) {
      const targetRole =
        verified.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(verified.phoneNumber)
          ? 'SUPER_ADMIN'
          : 'USER'
      const dbUser = await prisma.user.upsert({
        where: { phoneNumber: verified.phoneNumber },
        create: {
          phoneNumber: verified.phoneNumber,
          name: verified.name,
          phoneVerified: true,
          timezone: 'Asia/Tehran',
          locale: 'fa',
          platformRole: targetRole,
        },
        update: {
          name: verified.name,
          phoneVerified: true,
        },
      })
      user = {
        id: dbUser.id,
        phoneNumber: dbUser.phoneNumber,
        name: dbUser.name,
        phoneVerified: dbUser.phoneVerified,
        timezone: dbUser.timezone,
        locale: dbUser.locale,
        platformRole:
          dbUser.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(dbUser.phoneNumber)
            ? 'SUPER_ADMIN'
            : 'USER',
      }
    } else {
      const mem = findOrCreateUserByPhoneInMemory(verified.phoneNumber, {
        id: verified.id,
        name: verified.name,
        platformRole: verified.platformRole,
      })
      user = {
        id: mem.id,
        phoneNumber: mem.phoneNumber,
        name: mem.name,
        phoneVerified: mem.phoneVerified,
        timezone: mem.timezone,
        locale: mem.locale,
        platformRole: mem.platformRole,
      }
    }

    const sessionUser = {
      id: user.id,
      phoneNumber: user.phoneNumber,
      name: user.name ?? undefined,
      phoneVerified: user.phoneVerified,
      timezone: user.timezone,
      locale: user.locale,
      platformRole: user.platformRole,
    }

    const wantsMobileTokens =
      parsed.data.clientType === 'MOBILE' ||
      parsed.data.issueTokens === true ||
      req.headers.get('x-client-type')?.toLowerCase() === 'mobile'

    if (parsed.data.clientType !== 'MOBILE') {
      const token = createSessionToken(sessionUser)
      setSessionCookie(token)
    }

    let mobileTokens:
      | {
          tokenType: 'Bearer'
          accessToken: string
          accessTokenExpiresIn: number
          refreshToken: string
          refreshTokenExpiresAt: string
        }
      | undefined

    if (wantsMobileTokens) {
      const accessToken = createAccessToken(sessionUser)
      const issuedRefresh = await issueRefreshToken({
        userId: user.id,
        deviceInfo: parsed.data.deviceInfo ?? null,
        fcmToken: parsed.data.fcmToken ?? null,
      })
      mobileTokens = {
        tokenType: 'Bearer',
        accessToken,
        accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
        refreshToken: issuedRefresh.refreshToken,
        refreshTokenExpiresAt: issuedRefresh.expiresAt.toISOString(),
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: `خوش آمدید ${verified.name}! ورود بدون OTP انجام شد.`,
        redirectTo: verified.defaultRedirect,
        user: {
          ...sessionUser,
          name: user.name,
        },
        ...(mobileTokens ?? {}),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (err) {
    console.error('password-login error:', err)
    return NextResponse.json(
      { error: 'خطا در ورود با رمز عبور.' },
      { status: 500 },
    )
  }
}
