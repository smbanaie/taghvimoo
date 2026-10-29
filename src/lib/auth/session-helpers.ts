// src/lib/auth/session-helpers.ts
// Shared helpers for auth-related modules.
export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}
