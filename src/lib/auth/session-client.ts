// src/lib/auth/session-client.ts
// Client-side session helpers communicating with server-side /api/v1/auth/*.
// Never reads HttpOnly cookies or secrets in browser JavaScript.
import type { SessionUser } from './session';

export async function fetchCurrentSession(): Promise<SessionUser | null> {
  try {
    const res = await fetch('/api/v1/auth/me', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.user ?? null;
  } catch {
    return null;
  }
}

export async function logoutClient(): Promise<void> {
  try {
    await fetch('/api/v1/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
  } catch {
    // Redirect regardless so user exits dashboard cleanly
  }
}
