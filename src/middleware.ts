// src/middleware.ts
// Security middleware: rate limiting, secure headers, CSRF for state-changing endpoints.
import { NextResponse, type NextRequest } from 'next/server'
import { rateLimit, getClientIp } from '@/lib/security/rate-limit'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
// Public unauthenticated endpoints are exempt from CSRF (they're not browser-form submissions)
const CSRF_EXEMPT_PATHS = [
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/bookings',
  '/api/availability',
]
const SENSITIVE_PATHS = ['/api/auth/send-otp', '/api/auth/verify-otp', '/api/bookings']

const SECURE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const ip = getClientIp(request)

  // 1. Rate limiting on sensitive endpoints (bypass in development for E2E testing)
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

  // 3. CSRF token check for state-changing API endpoints (exempt public auth endpoints)
  if (
    STATE_CHANGING_METHODS.has(request.method) &&
    pathname.startsWith('/api/') &&
    !CSRF_EXEMPT_PATHS.some((p) => pathname.startsWith(p))
  ) {
    const csrfToken = request.headers.get('x-csrf-token')
    const cookieCsrf = request.cookies.get('csrf_token')?.value
    if (!csrfToken || !cookieCsrf || csrfToken !== cookieCsrf) {
      return NextResponse.json({ error: 'CSRF token نامعتبر است.' }, { status: 403 })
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
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self';",
  )

  return response
}

export const config = {
  matcher: ['/api/:path*'],
}
