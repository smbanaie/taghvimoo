// src/lib/auth/session.ts
// Session management using JWT in HTTP-only cookies.
// No Redis dependency — tokens are stateless JWTs.
import { sign, verify, type JwtPayload } from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const SECRET = process.env.NEXTAUTH_SECRET || 'dev-secret-change-in-production';
const COOKIE_NAME = 'tt_session';
const TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionUser {
  id: string;
  phoneNumber: string;
  name?: string;
  phoneVerified: boolean;
}

export type SessionPayload = JwtPayload & SessionUser;

export function createSessionToken(user: SessionUser): string {
  return sign(
    { ...user, iat: Math.floor(Date.now() / 1000) },
    SECRET,
    { expiresIn: TTL_SECONDS },
  );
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

    const decoded = verify(token, SECRET) as SessionPayload;
    return {
      id: decoded.id,
      phoneNumber: decoded.phoneNumber,
      name: decoded.name,
      phoneVerified: decoded.phoneVerified,
    };
  } catch {
    return null;
  }
}

export function requireSession(): SessionUser {
  const session = getSession();
  if (!session) {
    redirect('/auth');
  }
  return session;
}
