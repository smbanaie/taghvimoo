// src/app/api/v1/auth/me/route.ts
// GET /api/v1/auth/me -> Return the currently signed-in user's hydrated session.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { isDatabaseReady } from '@/lib/auth/session-helpers';
import { getSessionFromRequest, isSuperAdminPhone } from '@/lib/auth/session';
import { findUserByIdInMemory } from '@/lib/auth/user-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req);
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی باید وارد شوید.' },
      { status: 401 },
    );
  }

  if (await isDatabaseReady()) {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.id },
      select: {
        id: true,
        phoneNumber: true,
        name: true,
        phoneVerified: true,
        timezone: true,
        locale: true,
        platformRole: true,
      },
    });

    if (dbUser) {
      return NextResponse.json({
        user: {
          id: dbUser.id,
          phoneNumber: dbUser.phoneNumber,
          name: dbUser.name ?? undefined,
          phoneVerified: dbUser.phoneVerified,
          timezone: dbUser.timezone,
          locale: dbUser.locale,
          platformRole:
            dbUser.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(dbUser.phoneNumber)
              ? 'SUPER_ADMIN'
              : 'USER',
        },
      });
    }
  }

  const memUser = findUserByIdInMemory(session.id);
  if (memUser) {
    return NextResponse.json({
      user: {
        id: memUser.id,
        phoneNumber: memUser.phoneNumber,
        name: memUser.name ?? undefined,
        phoneVerified: memUser.phoneVerified,
        timezone: memUser.timezone,
        locale: memUser.locale,
        platformRole: memUser.platformRole,
      },
    });
  }

  return NextResponse.json({ user: session });
}
