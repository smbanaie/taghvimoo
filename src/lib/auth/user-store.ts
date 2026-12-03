// src/lib/auth/user-store.ts
// In-memory user store used when DATABASE_URL is not configured.
// Pinned to globalThis so route handlers share one process-wide store in dev.
import { isTestLoginEnabled, listSeededTestUsersForStore } from './test-accounts'

export interface InMemoryUser {
  id: string
  phoneNumber: string
  name: string | null
  timezone: string
  locale: string
  phoneVerified: boolean
  platformRole: 'USER' | 'SUPER_ADMIN'
  referralCode: string
  referredByUserId: string | null
  telegramChatId?: string | null
  instagramPsid?: string | null
  createdAt: Date
  updatedAt: Date
}

const globalForUsers = globalThis as unknown as {
  __ttUserStore?: Map<string, InMemoryUser>
  __ttUserStoreSeeded?: boolean
}

const usersById: Map<string, InMemoryUser> =
  globalForUsers.__ttUserStore ??
  (globalForUsers.__ttUserStore = new Map())

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateReferralCode(seed?: string): string {
  const raw = (seed || crypto.randomUUID()).replace(/[^a-zA-Z0-9]/g, '')
  let code = 'TT'
  for (let i = 0; i < 8; i++) {
    const ch = raw.charCodeAt(i % raw.length) || i * 17 + 7
    code += ALPHABET[(ch + i * 11) % ALPHABET.length]
  }
  return code
}

function ensureSeededUsers(): void {
  if (globalForUsers.__ttUserStoreSeeded) return
  globalForUsers.__ttUserStoreSeeded = true
  if (!isTestLoginEnabled()) return

  const now = new Date()
  for (const acc of listSeededTestUsersForStore()) {
    if (usersById.has(acc.id)) continue
    const byPhone = Array.from(usersById.values()).find(
      (u) => u.phoneNumber === acc.phoneNumber,
    )
    if (byPhone) continue
    usersById.set(acc.id, {
      id: acc.id,
      phoneNumber: acc.phoneNumber,
      name: acc.name,
      timezone: 'Asia/Tehran',
      locale: 'fa',
      phoneVerified: true,
      platformRole: acc.platformRole,
      referralCode: generateReferralCode(acc.id),
      referredByUserId: null,
      telegramChatId: null,
      instagramPsid: null,
      createdAt: now,
      updatedAt: now,
    })
  }
}

export function findUserByPhoneInMemory(phoneNumber: string): InMemoryUser | null {
  ensureSeededUsers()
  return (
    Array.from(usersById.values()).find((user) => user.phoneNumber === phoneNumber) ??
    null
  )
}

export function findUserByIdInMemory(id: string): InMemoryUser | null {
  ensureSeededUsers()
  return usersById.get(id) ?? null
}

export function findUserByTelegramChatIdInMemory(chatId: string): InMemoryUser | null {
  ensureSeededUsers()
  return (
    Array.from(usersById.values()).find((user) => user.telegramChatId === chatId) ??
    null
  )
}

export function findUserByInstagramPsidInMemory(psid: string): InMemoryUser | null {
  ensureSeededUsers()
  return (
    Array.from(usersById.values()).find((user) => user.instagramPsid === psid) ??
    null
  )
}

export function findUserByReferralCodeInMemory(code: string): InMemoryUser | null {
  ensureSeededUsers()
  const clean = code.trim().toUpperCase().replace(/\s+/g, '')
  return (
    Array.from(usersById.values()).find((user) => user.referralCode === clean) ??
    null
  )
}

export function findOrCreateUserByPhoneInMemory(
  phoneNumber: string,
  defaults?: { id?: string; name?: string | null; platformRole?: 'USER' | 'SUPER_ADMIN' },
): InMemoryUser {
  ensureSeededUsers()
  const existing = findUserByPhoneInMemory(phoneNumber)
  if (existing) {
    if (!existing.phoneVerified) {
      existing.phoneVerified = true
      existing.updatedAt = new Date()
    }
    if (!existing.referralCode) {
      existing.referralCode = generateReferralCode(existing.id)
    }
    if (!existing.name && defaults?.name) {
      existing.name = defaults.name
      existing.updatedAt = new Date()
    }
    return existing
  }

  const now = new Date()
  const id = defaults?.id || crypto.randomUUID()
  const isSuper =
    defaults?.platformRole === 'SUPER_ADMIN' ||
    (process.env.SUPER_ADMIN_PHONES || '')
      .split(',')
      .map((p) => p.trim())
      .includes(phoneNumber) ||
    (process.env.NODE_ENV !== 'production' && phoneNumber === '+989120000000')

  const created: InMemoryUser = {
    id,
    phoneNumber,
    name: defaults?.name ?? (isSuper ? 'مدیر ارشد سامانه' : null),
    timezone: 'Asia/Tehran',
    locale: 'fa',
    phoneVerified: true,
    platformRole: isSuper ? 'SUPER_ADMIN' : 'USER',
    referralCode: generateReferralCode(id),
    referredByUserId: null,
    telegramChatId: null,
    instagramPsid: null,
    createdAt: now,
    updatedAt: now,
  }
  usersById.set(created.id, created)
  return created
}

export function updateUserInMemory(
  id: string,
  patch: Partial<
    Pick<
      InMemoryUser,
      | 'name'
      | 'phoneNumber'
      | 'timezone'
      | 'locale'
      | 'referralCode'
      | 'referredByUserId'
      | 'telegramChatId'
      | 'instagramPsid'
    >
  >,
): InMemoryUser | null {
  ensureSeededUsers()
  const existing = usersById.get(id)
  if (!existing) return null

  const updated: InMemoryUser = {
    ...existing,
    ...patch,
    updatedAt: new Date(),
  }
  usersById.set(id, updated)
  return updated
}

export function listAllUsersInMemory(): InMemoryUser[] {
  ensureSeededUsers()
  return Array.from(usersById.values())
}
