// src/lib/auth/otp-store.ts
// In-memory OTP challenge store (fallback when DATABASE_URL is not configured).
// Shared between send-otp and verify-otp API routes.
export interface OtpChallenge {
  code: string;
  expires: number;
}

// Route handlers are bundled separately in dev, so module state is not always
// shared. Pin the store to globalThis to keep one store per server process.
const globalForOtp = globalThis as unknown as { __ttOtpStore?: Map<string, OtpChallenge> };

const store: Map<string, OtpChallenge> =
  globalForOtp.__ttOtpStore ?? (globalForOtp.__ttOtpStore = new Map());

export function getOtp(phone: string): OtpChallenge | null {
  const record = store.get(phone);
  if (!record) return null;
  if (Date.now() > record.expires) {
    store.delete(phone);
    return null;
  }
  return record;
}

export function setOtp(phone: string, code: string, expires: number): void {
  store.set(phone, { code, expires });
}

export function deleteOtp(phone: string): void {
  store.delete(phone);
}

export function clearAllOtps(): void {
  store.clear();
}
