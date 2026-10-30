// src/lib/auth/session-client.ts
// Client-side session management using document.cookie.
// Only use this in Client Components ('use client').

const SECRET = process.env.NEXTAUTH_SECRET || 'dev-secret-change-in-production';
const COOKIE_NAME = 'tt_session';
const TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionUser {
  id: string;
  phoneNumber: string;
  name?: string;
  phoneVerified: boolean;
  timezone?: string;
  locale?: string;
}

interface SessionPayload extends SessionUser {
  iat?: number;
  exp?: number;
}

function base64UrlDecode(input: string): ArrayBuffer {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function verifyJwt(token: string, secret: string): Promise<SessionUser | null> {
  try {
    const [headerB64, payloadB64, signatureB64] = token.split('.');
    if (!headerB64 || !payloadB64 || !signatureB64) return null;

    const encoder = new TextEncoder();
    const data = encoder.encode(`${headerB64}.${payloadB64}`);

    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );

    const sigBuffer = base64UrlDecode(signatureB64);
    const valid = await crypto.subtle.verify('HMAC', key, sigBuffer, data);
    if (!valid) return null;

    const payloadJson = new TextDecoder().decode(base64UrlDecode(payloadB64));
    const payload = JSON.parse(payloadJson) as SessionPayload;

    if (payload.exp && Date.now() >= payload.exp * 1000) return null;

    return {
      id: payload.id,
      phoneNumber: payload.phoneNumber,
      name: payload.name,
      phoneVerified: payload.phoneVerified,
    };
  } catch {
    return null;
  }
}

export function getSessionFromCookie(): SessionUser | null {
  if (typeof document === 'undefined') return null;

  try {
    const cookieString = document.cookie;
    const cookies = cookieString.split(';').reduce((acc, cookie) => {
      const [name, value] = cookie.trim().split('=');
      if (name === COOKIE_NAME) {
        return { ...acc, [name]: value };
      }
      return acc;
    }, {} as Record<string, string>);

    const token = cookies[COOKIE_NAME];
    if (!token) return null;

    const parts = token.split('.');
    if (parts.length !== 3) return null;

    try {
      const payloadJson = new TextDecoder().decode(base64UrlDecode(parts[1]));
      const payload = JSON.parse(payloadJson) as SessionPayload;

      if (payload.exp && Date.now() >= payload.exp * 1000) return null;

      return {
        id: payload.id,
        phoneNumber: payload.phoneNumber,
        name: payload.name,
        phoneVerified: payload.phoneVerified,
      };
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

export async function getSessionFromCookieAsync(): Promise<SessionUser | null> {
  if (typeof document === 'undefined') return null;

  try {
    const cookieString = document.cookie;
    const cookies = cookieString.split(';').reduce((acc, cookie) => {
      const [name, value] = cookie.trim().split('=');
      if (name === COOKIE_NAME) {
        return { ...acc, [name]: value };
      }
      return acc;
    }, {} as Record<string, string>);

    const token = cookies[COOKIE_NAME];
    if (!token) return null;

    return await verifyJwt(token, SECRET);
  } catch {
    return null;
  }
}

export function setSessionCookieClient(token: string): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_NAME}=${token}; path=/; max-age=${TTL_SECONDS}; SameSite=Lax`;
}

export function clearSessionCookieClient(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${COOKIE_NAME}=; path=/; max-age=0`;
}
