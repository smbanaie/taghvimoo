// src/app/api/v1/auth/logout/route.ts
// POST /api/v1/auth/logout -> Clear HttpOnly session cookie.
import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth/session';

export async function POST() {
  clearSessionCookie();
  return NextResponse.json({ success: true });
}
