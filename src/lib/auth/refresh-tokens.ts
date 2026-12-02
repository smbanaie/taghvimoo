// src/lib/auth/refresh-tokens.ts
// Server-only rotating refresh-token engine for React Native / API clients (ADR-0011).
// Stores only keyed HMAC-SHA256 token hashes; enforces atomic single-use rotation
// and revokes all active tokens for a user upon reuse detection.
import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { getAuthSecret } from './secret';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
  isSuperAdminPhone,
  type SessionUser,
} from './session';
import { isDatabaseReady } from './session-helpers';
import { findUserByIdInMemory } from './user-store';
import { fa } from '@/lib/translations/fa';

export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
const REFRESH_TOKEN_PREFIX = 'tt_rt_';

interface InMemoryRefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  deviceInfo: string | null;
  fcmToken: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

const globalForRefreshTokens = globalThis as unknown as {
  __ttRefreshTokensByHash?: Map<string, InMemoryRefreshTokenRecord>;
};

const tokensByHash: Map<string, InMemoryRefreshTokenRecord> =
  globalForRefreshTokens.__ttRefreshTokensByHash ??
  (globalForRefreshTokens.__ttRefreshTokensByHash = new Map());

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHmac('sha256', getAuthSecret()).update(rawToken).digest('hex');
}

function generateRawRefreshToken(): string {
  return `${REFRESH_TOKEN_PREFIX}${crypto.randomBytes(32).toString('base64url')}`;
}

export function isValidRefreshTokenFormat(rawToken: string): boolean {
  return (
    typeof rawToken === 'string' &&
    rawToken.startsWith(REFRESH_TOKEN_PREFIX) &&
    rawToken.length >= 32 &&
    rawToken.length <= 256
  );
}

function sanitizeOptionalString(value: string | null | undefined, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export async function issueRefreshToken(params: {
  userId: string;
  deviceInfo?: string | null;
  fcmToken?: string | null;
}): Promise<{
  refreshToken: string;
  expiresAt: Date;
  expiresInSeconds: number;
}> {
  const rawToken = generateRawRefreshToken();
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
  const deviceInfo = sanitizeOptionalString(params.deviceInfo, 200);
  const fcmToken = sanitizeOptionalString(params.fcmToken, 512);

  if (await isDatabaseReady()) {
    await prisma.refreshToken.create({
      data: {
        userId: params.userId,
        tokenHash,
        deviceInfo,
        fcmToken,
        expiresAt,
      },
    });
  } else {
    tokensByHash.set(tokenHash, {
      id: crypto.randomUUID(),
      userId: params.userId,
      tokenHash,
      deviceInfo,
      fcmToken,
      expiresAt,
      revokedAt: null,
      createdAt: now,
    });
  }

  return {
    refreshToken: rawToken,
    expiresAt,
    expiresInSeconds: REFRESH_TOKEN_TTL_SECONDS,
  };
}

export type RotateRefreshResult =
  | {
      ok: true;
      accessToken: string;
      accessTokenExpiresIn: number;
      refreshToken: string;
      refreshTokenExpiresAt: Date;
      user: SessionUser;
    }
  | {
      ok: false;
      status: number;
      error: string;
      reuseDetected?: boolean;
    };

export async function rotateRefreshToken(params: {
  refreshToken: string;
  deviceInfo?: string | null;
  fcmToken?: string | null;
}): Promise<RotateRefreshResult> {
  const rawToken = params.refreshToken.trim();
  if (!isValidRefreshTokenFormat(rawToken)) {
    return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
  }

  const tokenHash = hashRefreshToken(rawToken);
  const nextDeviceInfo = sanitizeOptionalString(params.deviceInfo, 200);
  const nextFcmToken = sanitizeOptionalString(params.fcmToken, 512);
  const now = new Date();

  if (await isDatabaseReady()) {
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            phoneNumber: true,
            name: true,
            phoneVerified: true,
            timezone: true,
            locale: true,
            platformRole: true,
          },
        },
      },
    });

    if (!existing || !existing.user) {
      return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
    }

    // Reuse detection: a previously rotated or revoked token was presented again.
    if (existing.revokedAt !== null) {
      await prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      return {
        ok: false,
        status: 401,
        error: fa.auth.refreshTokenReuseDetected,
        reuseDetected: true,
      };
    }

    if (now >= existing.expiresAt) {
      await prisma.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
    }

    const nextRawToken = generateRawRefreshToken();
    const nextTokenHash = hashRefreshToken(nextRawToken);
    const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);

    const rotated = await prisma.$transaction(async (tx) => {
      // Atomic single-use check-and-revoke to stop parallel race replays.
      const claimed = await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (claimed.count !== 1) {
        return { conflict: true as const };
      }

      await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: nextTokenHash,
          deviceInfo: nextDeviceInfo ?? existing.deviceInfo,
          fcmToken: nextFcmToken ?? existing.fcmToken,
          expiresAt: nextExpiresAt,
        },
      });

      return { conflict: false as const };
    });

    if (rotated.conflict) {
      await prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      return {
        ok: false,
        status: 401,
        error: fa.auth.refreshTokenReuseDetected,
        reuseDetected: true,
      };
    }

    const sessionUser: SessionUser = {
      id: existing.user.id,
      phoneNumber: existing.user.phoneNumber,
      name: existing.user.name ?? undefined,
      phoneVerified: existing.user.phoneVerified,
      timezone: existing.user.timezone,
      locale: existing.user.locale,
      platformRole:
        existing.user.platformRole === 'SUPER_ADMIN' ||
        isSuperAdminPhone(existing.user.phoneNumber)
          ? 'SUPER_ADMIN'
          : 'USER',
    };

    return {
      ok: true,
      accessToken: createAccessToken(sessionUser),
      accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken: nextRawToken,
      refreshTokenExpiresAt: nextExpiresAt,
      user: sessionUser,
    };
  }

  // In-memory path (development / offline DB fallback)
  const record = tokensByHash.get(tokenHash);
  if (!record) {
    return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
  }

  if (record.revokedAt !== null) {
    await revokeAllRefreshTokensForUser(record.userId);
    return {
      ok: false,
      status: 401,
      error: fa.auth.refreshTokenReuseDetected,
      reuseDetected: true,
    };
  }

  if (now >= record.expiresAt) {
    record.revokedAt = now;
    return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
  }

  const memUser = findUserByIdInMemory(record.userId);
  if (!memUser) {
    record.revokedAt = now;
    return { ok: false, status: 401, error: fa.auth.refreshTokenInvalid };
  }

  // Single-use revoke old & issue new
  record.revokedAt = now;

  const nextRawToken = generateRawRefreshToken();
  const nextTokenHash = hashRefreshToken(nextRawToken);
  const nextExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);

  tokensByHash.set(nextTokenHash, {
    id: crypto.randomUUID(),
    userId: record.userId,
    tokenHash: nextTokenHash,
    deviceInfo: nextDeviceInfo ?? record.deviceInfo,
    fcmToken: nextFcmToken ?? record.fcmToken,
    expiresAt: nextExpiresAt,
    revokedAt: null,
    createdAt: now,
  });

  const sessionUser: SessionUser = {
    id: memUser.id,
    phoneNumber: memUser.phoneNumber,
    name: memUser.name ?? undefined,
    phoneVerified: memUser.phoneVerified,
    timezone: memUser.timezone,
    locale: memUser.locale,
    platformRole:
      memUser.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(memUser.phoneNumber)
        ? 'SUPER_ADMIN'
        : 'USER',
  };

  return {
    ok: true,
    accessToken: createAccessToken(sessionUser),
    accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
    refreshToken: nextRawToken,
    refreshTokenExpiresAt: nextExpiresAt,
    user: sessionUser,
  };
}

export async function revokeRefreshToken(rawToken: string): Promise<boolean> {
  if (!isValidRefreshTokenFormat(rawToken.trim())) return false;
  const tokenHash = hashRefreshToken(rawToken.trim());
  const now = new Date();

  if (await isDatabaseReady()) {
    const res = await prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });
    return res.count > 0;
  }

  const record = tokensByHash.get(tokenHash);
  if (!record || record.revokedAt !== null) return false;
  record.revokedAt = now;
  return true;
}

export async function revokeAllRefreshTokensForUser(userId: string): Promise<number> {
  const now = new Date();
  if (await isDatabaseReady()) {
    const res = await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return res.count;
  }

  let count = 0;
  for (const record of Array.from(tokensByHash.values())) {
    if (record.userId === userId && record.revokedAt === null) {
      record.revokedAt = now;
      count += 1;
    }
  }
  return count;
}
