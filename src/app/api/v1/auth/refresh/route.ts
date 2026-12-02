// src/app/api/v1/auth/refresh/route.ts
// POST /api/v1/auth/refresh -> Atomic rotating refresh token exchange for Mobile / API clients.
// DELETE /api/v1/auth/refresh -> Revoke current refresh token or all active sessions for the user.
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionFromRequest } from '@/lib/auth/session';
import {
  revokeAllRefreshTokensForUser,
  revokeRefreshToken,
  rotateRefreshToken,
} from '@/lib/auth/refresh-tokens';
import { fa } from '@/lib/translations/fa';

export const dynamic = 'force-dynamic';

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(1, fa.auth.refreshTokenMissing).max(256),
  deviceInfo: z.string().trim().max(200).optional(),
  fcmToken: z.string().trim().max(512).optional(),
});

const revokeSchema = z.object({
  refreshToken: z.string().trim().min(1).max(256).optional(),
  revokeAll: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const raw = await req.json().catch(() => null);
  const parsed = refreshSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || fa.auth.refreshTokenMissing },
      { status: 400 },
    );
  }

  const result = await rotateRefreshToken({
    refreshToken: parsed.data.refreshToken,
    deviceInfo: parsed.data.deviceInfo,
    fcmToken: parsed.data.fcmToken,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        ...(result.reuseDetected ? { code: 'REFRESH_TOKEN_REUSE_DETECTED' } : {}),
      },
      {
        status: result.status,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }

  return NextResponse.json(
    {
      success: true,
      tokenType: 'Bearer',
      accessToken: result.accessToken,
      accessTokenExpiresIn: result.accessTokenExpiresIn,
      refreshToken: result.refreshToken,
      refreshTokenExpiresAt: result.refreshTokenExpiresAt.toISOString(),
      user: result.user,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function DELETE(req: NextRequest) {
  const raw = await req.json().catch(() => ({}));
  const parsed = revokeSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: fa.auth.refreshTokenInvalid }, { status: 400 });
  }

  if (parsed.data.revokeAll) {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: 'برای لغو همهٔ نشست‌ها باید وارد شوید.' }, { status: 401 });
    }
    const revokedCount = await revokeAllRefreshTokensForUser(session.id);
    return NextResponse.json({
      success: true,
      message: fa.auth.sessionRevoked,
      revokedCount,
    });
  }

  if (!parsed.data.refreshToken) {
    return NextResponse.json({ error: fa.auth.refreshTokenMissing }, { status: 400 });
  }

  await revokeRefreshToken(parsed.data.refreshToken);
  return NextResponse.json({
    success: true,
    message: fa.auth.sessionRevoked,
  });
}
