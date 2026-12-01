// src/lib/auth/user-store.ts
// In-memory user store used when DATABASE_URL is not configured.
// Pinned to globalThis so route handlers share one process-wide store in dev.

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
  createdAt: Date
  updatedAt: Date
}

const globalForUsers = globalThis as unknown as {
  __ttUserStore?: Map<string, InMemoryUser>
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

export function findUserByPhoneInMemory(phoneNumber: string): InMemoryUser | null {
  return (
    Array.from(usersById.values()).find((user) => user.phoneNumber === phoneNumber) ??
    null
  )
}

export function findUserByIdInMemory(id: string): InMemoryUser | null {
  return usersById.get(id) ?? null
}

export function findUserByReferralCodeInMemory(code: string): InMemoryUser | null {
  const clean = code.trim().toUpperCase().replace(/\s+/g, '')
  return (
    Array.from(usersById.values()).find((user) => user.referralCode === clean) ??
    null
  )
}

export function findOrCreateUserByPhoneInMemory(phoneNumber: string): InMemoryUser {
  const existing = findUserByPhoneInMemory(phoneNumber)
  if (existing) {
    if (!existing.phoneVerified) {
      existing.phoneVerified = true
      existing.updatedAt = new Date()
    }
    if (!existing.referralCode) {
      existing.referralCode = generateReferralCode(existing.id)
    }
    return existing
  }

  const now = new Date()
  const id = crypto.randomUUID()
  const isSuper =
    (process.env.SUPER_ADMIN_PHONES || '')
      .split(',')
      .map((p) => p.trim())
      .includes(phoneNumber) ||
    (process.env.NODE_ENV !== 'production' && phoneNumber === '+989120000000')

  const created: InMemoryUser = {
    id,
    phoneNumber,
    name: isSuper ? 'مدیر ارشد سامانه' : null,
    timezone: 'Asia/Tehran',
    locale: 'fa',
    phoneVerified: true,
    platformRole: isSuper ? 'SUPER_ADMIN' : 'USER',
    referralCode: generateReferralCode(id),
    referredByUserId: null,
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
      'name' | 'phoneNumber' | 'timezone' | 'locale' | 'referralCode' | 'referredByUserId'
    >
  >,
): InMemoryUser | null {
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
  return Array.from(usersById.values())
}
