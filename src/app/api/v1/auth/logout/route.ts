// src/app/api/v1/auth/logout/route.ts
// POST /api/v1/auth/logout -> Clear HttpOnly cookie (Web) and revoke refresh token(s) (Mobile).
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { clearSessionCookie, getSessionFromRequest } from '@/lib/auth/session';
import {
  revokeAllRefreshTokensForUser,
  revokeRefreshToken,
} from '@/lib/auth/refresh-tokens';

const logoutSchema = z
  .object({
    refreshToken: z.string().trim().max(256).optional(),
    revokeAll: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(req: NextRequest) {
  clearSessionCookie();

  const raw = await req.json().catch(() => undefined);
  const parsed = logoutSchema.safeParse(raw);

  if (parsed.success && parsed.data) {
    if (parsed.data.refreshToken) {
      await revokeRefreshToken(parsed.data.refreshToken);
    }
    if (parsed.data.revokeAll) {
      const session = getSessionFromRequest(req);
      if (session) {
        await revokeAllRefreshTokensForUser(session.id);
      }
    }
  }

  return NextResponse.json({ success: true });
}
