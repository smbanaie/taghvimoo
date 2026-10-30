// src/lib/security/rate-limit.ts
// In-memory rate limiter with per-IP and per-endpoint windows.
// For production, replace with Redis-backed store.
interface RateLimitRecord {
  count: number
  resetAt: number
}

const stores = new Map<string, RateLimitRecord>()

const WINDOW_MS = 60 * 1000 // 1 minute
const MAX_REQUESTS = process.env.NODE_ENV === 'development' ? 1000 : 60 // per minute per IP

export function rateLimit(key: string, options?: { windowMs?: number; max?: number }): {
  allowed: boolean
  remaining: number
  resetAt: number
} {
  const windowMs = options?.windowMs ?? WINDOW_MS
  const max = options?.max ?? MAX_REQUESTS
  const now = Date.now()

  const record = stores.get(key)

  if (!record || now > record.resetAt) {
    stores.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, remaining: max - 1, resetAt: now + windowMs }
  }

  if (record.count >= max) {
    return { allowed: false, remaining: 0, resetAt: record.resetAt }
  }

  record.count++
  return { allowed: true, remaining: max - record.count, resetAt: record.resetAt }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0].trim()
  return 'unknown'
}

export function clearRateLimitStore(): void {
  stores.clear()
}
