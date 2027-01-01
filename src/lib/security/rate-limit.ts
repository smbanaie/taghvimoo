// src/lib/security/rate-limit.ts
// Distributed-ready rate limiter: uses Upstash/Redis REST pipeline when
// UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are configured,
// and falls back transparently to a process-wide in-memory store.

interface RateLimitRecord {
  count: number
  resetAt: number
}

const globalForRateLimit = globalThis as unknown as {
  __ttRateLimitStore?: Map<string, RateLimitRecord>
}

const stores: Map<string, RateLimitRecord> =
  globalForRateLimit.__ttRateLimitStore ??
  (globalForRateLimit.__ttRateLimitStore = new Map())

const WINDOW_MS = 60 * 1000 // 1 minute
const MAX_REQUESTS = process.env.NODE_ENV === 'development' ? 1000 : 60

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
  backend: 'redis' | 'memory'
}

export function rateLimit(
  key: string,
  options?: { windowMs?: number; max?: number },
): RateLimitResult {
  const windowMs = options?.windowMs ?? WINDOW_MS
  const max = options?.max ?? MAX_REQUESTS
  const now = Date.now()

  const record = stores.get(key)

  if (!record || now > record.resetAt) {
    stores.set(key, { count: 1, resetAt: now + windowMs })
    return { allowed: true, remaining: Math.max(0, max - 1), resetAt: now + windowMs, backend: 'memory' }
  }

  if (record.count >= max) {
    return { allowed: false, remaining: 0, resetAt: record.resetAt, backend: 'memory' }
  }

  record.count++
  return {
    allowed: true,
    remaining: Math.max(0, max - record.count),
    resetAt: record.resetAt,
    backend: 'memory',
  }
}

const RATE_LIMIT_LUA =
  "local c = redis.call('INCR', KEYS[1]); if c == 1 or redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; return {c, redis.call('PTTL', KEYS[1])}"

export async function rateLimitAsync(
  key: string,
  options?: { windowMs?: number; max?: number },
): Promise<RateLimitResult> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim()
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim()

  if (!redisUrl || !redisToken) {
    return rateLimit(key, options)
  }

  const windowMs = options?.windowMs ?? WINDOW_MS
  const max = options?.max ?? MAX_REQUESTS
  const now = Date.now()
  const redisKey = `tt:rl:${key}`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1500)

  try {
    const res = await fetch(redisUrl.replace(/\/+$/, ''), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redisToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['EVAL', RATE_LIMIT_LUA, '1', redisKey, String(windowMs)]),
      signal: controller.signal,
    })

    if (!res.ok) {
      warnRedisFallback(`http_${res.status}`)
      return rateLimit(key, options)
    }

    const data = (await res.json()) as { result?: [number, number] }
    const count = Number(data?.result?.[0] ?? 1)
    const pttl = Math.max(1000, Number(data?.result?.[1] ?? windowMs))

    return {
      allowed: count <= max,
      remaining: Math.max(0, max - count),
      resetAt: now + pttl,
      backend: 'redis',
    }
  } catch (err) {
    warnRedisFallback(err instanceof Error ? err.name : 'network_error')
    return rateLimit(key, options)
  } finally {
    clearTimeout(timer)
  }
}

let lastRedisWarnAt = 0
function warnRedisFallback(reason: string): void {
  const now = Date.now()
  if (now - lastRedisWarnAt > 60_000) {
    lastRedisWarnAt = now
    console.warn(`[rate-limit] Redis unavailable (${reason}); falling back to process memory.`)
  }
}

const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/
const IPV6_RE = /^[0-9a-fA-F:]{2,45}$/

export function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim().replace(/^\[|\]$/g, '')
  if (!trimmed || trimmed.length > 45) return null
  if (IPV4_RE.test(trimmed)) return trimmed
  if (trimmed.includes(':') && IPV6_RE.test(trimmed)) return trimmed.toLowerCase()
  return null
}

export function getClientIp(req: Request): string {
  const realIp = sanitizeIp(req.headers.get('x-real-ip'))
  const forwarded = req.headers.get('x-forwarded-for')
  const trustedHops = Math.max(
    0,
    Number.parseInt(process.env.TRUSTED_PROXY_HOPS || '0', 10) || 0,
  )
  if (forwarded) {
    const hops = forwarded
      .split(',')
      .map((h) => sanitizeIp(h))
      .filter((h): h is string => Boolean(h))
    if (hops.length > 0) {
      if (trustedHops > 0) {
        return hops.length >= trustedHops ? hops[hops.length - trustedHops] : hops[0]
      }
      if (realIp) return realIp
      return hops[hops.length - 1]
    }
  }
  return realIp ?? 'unknown'
}

export function clearRateLimitStore(): void {
  stores.clear()
}
