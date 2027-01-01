// src/lib/tenants/passcode.ts
// Server-side hashing and verification for optional private-business booking passcodes.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const KEY_LEN = 64

export function hashAccessPasscode(raw: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(raw.trim(), salt, KEY_LEN).toString('hex')
  return `${salt}:${derived}`
}

export function verifyAccessPasscode(raw: string | null | undefined, storedHash: string | null | undefined): boolean {
  if (!storedHash) return true
  if (!raw || typeof raw !== 'string') return false
  const parts = storedHash.split(':')
  if (parts.length !== 2) return false
  const [salt, hex] = parts
  if (!salt || !hex) return false
  try {
    const expected = Buffer.from(hex, 'hex')
    const actual = scryptSync(raw.trim(), salt, expected.length)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}
