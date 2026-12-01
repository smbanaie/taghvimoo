// src/lib/phone.ts
// Canonical Iranian mobile number helpers.
// Users are persisted in the `+98XXXXXXXXXX` form (see /api/auth/verify-otp),
// so any server-side flow that resolves a user by phone MUST normalise first.
import { toLatinDigits } from '@/lib/jalali/adapter'

/** Normalise any Iranian mobile input to `+98XXXXXXXXXX`. */
export function normalizeIranianPhone(input: string): string {
  const digits = toLatinDigits(input || '').replace(/\D/g, '')
  let national = digits
  if (national.startsWith('0098')) national = national.slice(4)
  else if (national.startsWith('98') && national.length === 12) national = national.slice(2)
  if (national.length === 10 && national.startsWith('9')) national = `0${national}`
  if (national.startsWith('0')) national = national.slice(1)
  return `+98${national}`
}

/** Normalise any Iranian mobile input to national `0XXXXXXXXXX` form. */
export function toNationalIranianPhone(input: string): string {
  const canonical = normalizeIranianPhone(input)
  return `0${canonical.slice(3)}`
}
