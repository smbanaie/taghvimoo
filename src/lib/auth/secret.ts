// src/lib/auth/secret.ts
// Server-only signing secret resolver.
// Never import this file from Client Components.
import crypto from 'node:crypto';

const globalForSecret = globalThis as unknown as {
  __ttAuthSecret?: string;
};

export function getAuthSecret(): string {
  const configured = process.env.NEXTAUTH_SECRET?.trim();
  if (configured) return configured;

  if (!globalForSecret.__ttAuthSecret) {
    globalForSecret.__ttAuthSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSecret.__ttAuthSecret;
}
