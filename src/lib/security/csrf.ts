// src/lib/security/csrf.ts
// CSRF token generation and validation helpers.
// Tokens are stored in HTTP-only cookies and sent via X-CSRF-Token header.
import { cookies } from 'next/headers'

const CSRF_COOKIE = 'csrf_token'

export function generateCsrfToken(): string {
  return crypto.randomUUID()
}

export function setCsrfCookie(token: string): void {
  const cookieStore = cookies()
  cookieStore.set(CSRF_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  })
}

export function getCsrfToken(): string | null {
  try {
    const cookieStore = cookies()
    return cookieStore.get(CSRF_COOKIE)?.value ?? null
  } catch {
    return null
  }
}
