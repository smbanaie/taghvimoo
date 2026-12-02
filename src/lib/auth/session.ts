// src/lib/auth/session.ts
// Server-side session management using JWT in HttpOnly cookies (Web)
// or Authorization: Bearer headers (React Native / API clients).
// Only use this in Server Components and API Routes.
import { sign, verify, type JwtPayload } from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAuthSecret } from './secret';

const COOKIE_NAME = 'tt_session';
const TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days (Web HttpOnly cookie)
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 15; // 15 minutes (Mobile Bearer JWT)

export type PlatformRoleType = 'USER' | 'SUPER_ADMIN';

export interface SessionUser {
  id: string;
  phoneNumber: string;
  name?: string;
  phoneVerified: boolean;
  timezone?: string;
  locale?: string;
  platformRole?: PlatformRoleType;
}

export type SessionPayload = JwtPayload & SessionUser;

export function isSuperAdminPhone(phoneNumber: string): boolean {
  const configured = (process.env.SUPER_ADMIN_PHONES || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (configured.includes(phoneNumber)) return true;
  if (process.env.NODE_ENV !== 'production' && phoneNumber === '+989120000000') {
    return true;
  }
  return false;
}

export function isSuperAdminSession(session: SessionUser | null): boolean {
  if (!session) return false;
  return session.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(session.phoneNumber);
}

export function createSessionToken(user: SessionUser): string {
  return sign(
    { ...user, tokenType: 'session', iat: Math.floor(Date.now() / 1000) },
    getAuthSecret(),
    { expiresIn: TTL_SECONDS },
  );
}

export function createAccessToken(user: SessionUser): string {
  return sign(
    { ...user, tokenType: 'access', iat: Math.floor(Date.now() / 1000) },
    getAuthSecret(),
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
  );
}

export function verifySessionToken(token: string): SessionUser | null {
  try {
    const decoded = verify(token, getAuthSecret()) as SessionPayload;
    return {
      id: decoded.id,
      phoneNumber: decoded.phoneNumber,
      name: decoded.name,
      phoneVerified: decoded.phoneVerified,
      timezone: decoded.timezone ?? 'Asia/Tehran',
      locale: decoded.locale ?? 'fa',
      platformRole:
        decoded.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(decoded.phoneNumber)
          ? 'SUPER_ADMIN'
          : 'USER',
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(token: string): void {
  const cookieStore = cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: TTL_SECONDS,
  });
}

export function clearSessionCookie(): void {
  const cookieStore = cookies();
  cookieStore.set(COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function getSession(): SessionUser | null {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    if (!token) return null;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export function getSessionFromRequest(req?: Request): SessionUser | null {
  if (req) {
    const authHeader = req.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const bearerToken = authHeader.slice(7).trim();
      if (bearerToken) {
        return verifySessionToken(bearerToken);
      }
    }
  }
  return getSession();
}

export function requireSession(): SessionUser {
  const session = getSession();
  if (!session) {
    redirect('/auth');
  }
  return session;
}
