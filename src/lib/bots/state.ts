// src/lib/bots/state.ts
// Persistent cross-instance bot security state backed by Prisma VerificationToken
// when PostgreSQL is configured, with globalThis Map fallback for local/preview mode.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'

const LINK_PREFIX = 'tg-link:'
const DEDUPE_PREFIX = 'bot-dedupe:'

interface MemLinkEntry {
  userId: string
  expiresAt: number
}

const globalForBotState = globalThis as unknown as {
  __ttBotLinkCodes?: Map<string, MemLinkEntry>
  __ttBotDedupe?: Map<string, number>
}

const memLinks: Map<string, MemLinkEntry> =
  globalForBotState.__ttBotLinkCodes ?? (globalForBotState.__ttBotLinkCodes = new Map())

const memDedupe: Map<string, number> =
  globalForBotState.__ttBotDedupe ?? (globalForBotState.__ttBotDedupe = new Map())

function pruneMemory(): void {
  const now = Date.now()
  memLinks.forEach((entry, hash) => {
    if (entry.expiresAt <= now) memLinks.delete(hash)
  })
  memDedupe.forEach((exp, key) => {
    if (exp <= now) memDedupe.delete(key)
  })
}

export async function storeTelegramLinkCode(
  userId: string,
  codeHash: string,
  ttlMs: number,
): Promise<Date> {
  const expiresAt = new Date(Date.now() + ttlMs)
  if (await isDatabaseReady()) {
    const identifier = `${LINK_PREFIX}${userId}`
    await prisma.$transaction([
      prisma.verificationToken.deleteMany({ where: { identifier } }),
      prisma.verificationToken.create({
        data: {
          identifier,
          token: codeHash,
          expires: expiresAt,
        },
      }),
    ])
    return expiresAt
  }

  pruneMemory()
  memLinks.forEach((entry, hash) => {
    if (entry.userId === userId) memLinks.delete(hash)
  })
  memLinks.set(codeHash, { userId, expiresAt: expiresAt.getTime() })
  return expiresAt
}

export async function consumeTelegramLinkCode(codeHash: string): Promise<string | null> {
  const now = new Date()
  if (await isDatabaseReady()) {
    return prisma.$transaction(async (tx) => {
      const row = await tx.verificationToken.findFirst({
        where: {
          token: codeHash,
          identifier: { startsWith: LINK_PREFIX },
          expires: { gt: now },
        },
        select: { id: true, identifier: true },
      })
      if (!row) return null
      const deleted = await tx.verificationToken.deleteMany({
        where: { id: row.id, expires: { gt: now } },
      })
      if (deleted.count === 0) return null
      return row.identifier.slice(LINK_PREFIX.length) || null
    })
  }

  pruneMemory()
  const entry = memLinks.get(codeHash)
  if (!entry || entry.expiresAt <= now.getTime()) {
    memLinks.delete(codeHash)
    return null
  }
  memLinks.delete(codeHash)
  return entry.userId
}

export async function isWebhookEventProcessed(
  channel: 'telegram' | 'instagram',
  eventKey: string,
): Promise<boolean> {
  const identifier = `${DEDUPE_PREFIX}${channel}:${eventKey}`
  const now = new Date()
  if (await isDatabaseReady()) {
    const row = await prisma.verificationToken.findFirst({
      where: { identifier, expires: { gt: now } },
      select: { id: true },
    })
    return Boolean(row)
  }

  pruneMemory()
  const exp = memDedupe.get(identifier)
  return Boolean(exp && exp > now.getTime())
}

export async function markWebhookEventProcessed(
  channel: 'telegram' | 'instagram',
  eventKey: string,
  ttlMs: number,
): Promise<void> {
  const identifier = `${DEDUPE_PREFIX}${channel}:${eventKey}`
  const expires = new Date(Date.now() + ttlMs)
  if (await isDatabaseReady()) {
    const existing = await prisma.verificationToken.findFirst({
      where: { identifier },
      select: { id: true },
    })
    if (existing) {
      await prisma.verificationToken.update({
        where: { id: existing.id },
        data: { expires },
      })
      return
    }
    await prisma.verificationToken.create({
      data: { identifier, token: 'processed', expires },
    })
    return
  }

  pruneMemory()
  memDedupe.set(identifier, expires.getTime())
  if (memDedupe.size > 10_000) {
    const oldest = memDedupe.keys().next().value
    if (oldest) memDedupe.delete(oldest)
  }
}

export function clearBotStateMemory(): void {
  memLinks.clear()
  memDedupe.clear()
}
