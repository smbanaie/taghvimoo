// src/middleware.ts
// Security middleware: distributed rate limiting, secure headers, and CSRF Origin/Token checks.
import { NextResponse, type NextRequest } from 'next/server'
import { rateLimitAsync, getClientIp } from '@/lib/security/rate-limit'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function isPublicMutation(pathname: string, method: string): boolean {
  if (
    pathname === '/api/auth/send-otp' ||
    pathname === '/api/auth/verify-otp' ||
    pathname === '/api/auth/password-login'
  ) {
    return true
  }
  if (
    (pathname === '/api/v1/bots/telegram/webhook' ||
      pathname === '/api/v1/bots/instagram/webhook') &&
    method === 'POST'
  ) {
    return true
  }
  if (pathname === '/api/bookings' && method === 'POST') {
    return true
  }
  if (pathname === '/api/v1/payments/verify' && method === 'POST') {
    return true
  }
  if (pathname === '/api/v1/auth/refresh' && method === 'POST') {
    return true
  }
  return false
}

const SENSITIVE_BUCKETS: Array<{ prefix: string; bucket: string; maxProd: number }> = [
  { prefix: '/api/auth/send-otp', bucket: 'send-otp', maxProd: 10 },
  { prefix: '/api/auth/verify-otp', bucket: 'verify-otp', maxProd: 15 },
  { prefix: '/api/auth/password-login', bucket: 'password-login', maxProd: 15 },
  { prefix: '/api/v1/auth/refresh', bucket: 'auth-refresh', maxProd: 30 },
  { prefix: '/api/bookings', bucket: 'bookings', maxProd: 20 },
  { prefix: '/api/v1/bots/telegram/webhook', bucket: 'tg-webhook', maxProd: 120 },
  { prefix: '/api/v1/bots/instagram/webhook', bucket: 'ig-webhook', maxProd: 120 },
]

const SECURE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function resolveExpectedHost(request: NextRequest): string | null {
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const host = request.headers.get('host')?.trim()
  const candidate = fwdHost || host || null
  if (!candidate || /[\s/@\\]/.test(candidate)) return null
  return candidate.toLowerCase()
}

function isSameOriginMutation(request: NextRequest): boolean {
  const authHeader = request.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    return true
  }

  const csrfToken = request.headers.get('x-csrf-token')
  const cookieCsrf = request.cookies.get('csrf_token')?.value
  if (csrfToken && cookieCsrf && csrfToken === cookieCsrf) {
    return true
  }

  const secFetchSite = request.headers.get('sec-fetch-site')
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false
  }

  const expectedHost = resolveExpectedHost(request)
  const origin = request.headers.get('origin')
  if (origin && expectedHost) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost
    } catch {
      return false
    }
  }

  const referer = request.headers.get('referer')
  if (referer && expectedHost) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost
    } catch {
      return false
    }
  }

  if (secFetchSite === 'same-origin') {
    return true
  }

  if (process.env.STRICT_CSRF_ORIGIN === '1') {
    return false
  }

  // Allow non-browser API clients without Origin/Referer/Sec-Fetch-Site when strict mode is off
  return !origin
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isApi = pathname.startsWith('/api/')

  if (isApi) {
    const ip = getClientIp(request)
    const isDev = process.env.NODE_ENV === 'development'

    const matchedBucket = SENSITIVE_BUCKETS.find((entry) => pathname.startsWith(entry.prefix))
    if (matchedBucket) {
      const limit = await rateLimitAsync(`rl:${matchedBucket.bucket}:${ip}`, {
        windowMs: 60 * 1000,
        max: isDev ? 1000 : matchedBucket.maxProd,
      })
      if (!limit.allowed) {
        return NextResponse.json(
          { error: 'تعداد درخواست بیش از حد مجاز است. لطفاً بعداً تلاش کنید.' },
          { status: 429 },
        )
      }
    }

    const isWebhook =
      pathname.startsWith('/api/v1/bots/telegram/webhook') ||
      pathname.startsWith('/api/v1/bots/instagram/webhook')
    if (!isWebhook) {
      const limit = await rateLimitAsync(`rl:api:${ip}`, {
        windowMs: 60 * 1000,
        max: isDev ? 1000 : 120,
      })
      if (!limit.allowed) {
        return NextResponse.json(
          { error: 'نرخ درخواست بیش از حد مجاز است.' },
          { status: 429 },
        )
      }
    }

    if (
      STATE_CHANGING_METHODS.has(request.method) &&
      !isPublicMutation(pathname, request.method)
    ) {
      if (!isSameOriginMutation(request)) {
        return NextResponse.json(
          { error: 'درخواست نامعتبر (بررسی امنیتی مبدأ رد شد).' },
          { status: 403 },
        )
      }
    }
  }

  const response = NextResponse.next()

  Object.entries(SECURE_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value)
  })

  if (process.env.NODE_ENV === 'production') {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains; preload',
    )
  }

  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self';",
  )

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)',
  ],
}
