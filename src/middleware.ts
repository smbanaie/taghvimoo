// src/middleware.ts
// Security middleware: rate limiting, secure headers, and CSRF Origin/Token checks.
import { NextResponse, type NextRequest } from 'next/server'
import { rateLimit, getClientIp } from '@/lib/security/rate-limit'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

// Public unauthenticated endpoints do not require authenticated CSRF verification.
function isPublicMutation(pathname: string, method: string): boolean {
  if (
    pathname === '/api/auth/send-otp' ||
    pathname === '/api/auth/verify-otp' ||
    pathname === '/api/auth/password-login'
  ) {
    return true
  }
  // External bot webhook receivers verify their own secret token / HMAC signature
  if (
    (pathname === '/api/v1/bots/telegram/webhook' ||
      pathname === '/api/v1/bots/instagram/webhook') &&
    method === 'POST'
  ) {
    return true
  }
  // Public booking creation and payment gateway verification callbacks are open to external callers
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

const SENSITIVE_PATHS = [
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/auth/password-login',
  '/api/v1/auth/refresh',
  '/api/bookings',
]

const SECURE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

function isSameOriginMutation(request: NextRequest): boolean {
  // Mobile/API clients using explicit Authorization: Bearer are immune to browser CSRF
  const authHeader = request.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    return true
  }

  // Explicit double-submit CSRF token header
  const csrfToken = request.headers.get('x-csrf-token')
  const cookieCsrf = request.cookies.get('csrf_token')?.value
  if (csrfToken && cookieCsrf && csrfToken === cookieCsrf) {
    return true
  }

  // Same-origin verification via Origin / Referer against Host / X-Forwarded-Host
  const expectedHost =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  const origin = request.headers.get('origin')
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host
      return originHost === expectedHost
    } catch {
      return false
    }
  }

  const referer = request.headers.get('referer')
  if (referer && expectedHost) {
    try {
      const refererHost = new URL(referer).host
      return refererHost === expectedHost
    } catch {
      return false
    }
  }

  // Allow non-browser same-host API test clients (e.g. Playwright page.request) when no cross-site Origin is set
  const secFetchSite = request.headers.get('sec-fetch-site')
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false
  }

  return !origin
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const ip = getClientIp(request)

  // 1. Rate limiting on sensitive endpoints (relaxed in development for E2E testing)
  if (SENSITIVE_PATHS.some((p) => pathname.startsWith(p))) {
    const limit = rateLimit(`sms:${ip}`, {
      windowMs: 60 * 1000,
      max: process.env.NODE_ENV === 'development' ? 1000 : 10,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'تعداد درخواست بیش از حد مجاز است. لطفاً بعداً تلاش کنید.' },
        { status: 429 },
      )
    }
  }

  // 2. Rate limiting on all API routes (general)
  if (pathname.startsWith('/api/')) {
    const limit = rateLimit(`api:${ip}`, {
      windowMs: 60 * 1000,
      max: process.env.NODE_ENV === 'development' ? 1000 : 100,
    })
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'نرخ درخواست بیش از حد مجاز است.' },
        { status: 429 },
      )
    }
  }

  // 3. CSRF / Same-Origin check for authenticated state-changing API mutations
  if (
    STATE_CHANGING_METHODS.has(request.method) &&
    pathname.startsWith('/api/') &&
    !isPublicMutation(pathname, request.method)
  ) {
    if (!isSameOriginMutation(request)) {
      return NextResponse.json(
        { error: 'درخواست نامعتبر (بررسی امنیتی مبدأ رد شد).' },
        { status: 403 },
      )
    }
  }

  const response = NextResponse.next()

  // 4. Secure headers
  Object.entries(SECURE_HEADERS).forEach(([key, value]) => {
    response.headers.set(key, value)
  })

  // 5. HSTS in production
  if (process.env.NODE_ENV === 'production') {
    response.headers.set(
      'Strict-Transport-Security',
      'max-age=31536000; includeSubDomains; preload',
    )
  }

  // 6. Content Security Policy
  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self';",
  )

  return response
}

export const config = {
  matcher: ['/api/:path*'],
}
