// src/app/api/auth/verify-otp/route.ts
// POST /api/auth/verify-otp
// Body: { phoneNumber: string, code: string }
// Verifies OTP and creates a session.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
  createSessionToken,
  isSuperAdminPhone,
  setSessionCookie,
} from '@/lib/auth/session';
import { issueRefreshToken } from '@/lib/auth/refresh-tokens';
import { normalizeDigits } from '@/lib/jalali/adapter';
import { getOtp, deleteOtp } from '@/lib/auth/otp-store';
import { getAuthSecret } from '@/lib/auth/secret';
import { isDatabaseReady } from '@/lib/auth/session-helpers';
import {
  findOrCreateUserByPhoneInMemory,
  findUserByPhoneInMemory,
} from '@/lib/auth/user-store';
import { applyReferralCode } from '@/lib/finance/repository';
import { listBusinessIdsForUser } from '@/lib/tenants/repository';

function normalizePhone(phone: string): string {
  return normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '');
}

// Normalized user shape shared by the database and in-memory paths
interface AppUser {
  id: string;
  phoneNumber: string;
  name: string | null;
  phoneVerified: boolean;
  timezone: string;
  locale: string;
  platformRole: 'USER' | 'SUPER_ADMIN';
}

async function findUserByPhone(phone: string): Promise<AppUser | null> {
  if (!(await isDatabaseReady())) {
    const mem = findUserByPhoneInMemory(phone);
    if (!mem) return null;
    return {
      id: mem.id,
      phoneNumber: mem.phoneNumber,
      name: mem.name,
      phoneVerified: mem.phoneVerified,
      timezone: mem.timezone,
      locale: mem.locale,
      platformRole: mem.platformRole,
    };
  }
  const user = await prisma.user.findUnique({
    where: { phoneNumber: phone },
  });
  if (!user) return null;
  return {
    id: user.id,
    phoneNumber: user.phoneNumber,
    name: user.name,
    phoneVerified: user.phoneVerified,
    timezone: user.timezone,
    locale: user.locale,
    platformRole:
      user.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(user.phoneNumber)
        ? 'SUPER_ADMIN'
        : 'USER',
  };
}

async function createUser(phone: string): Promise<AppUser> {
  if (await isDatabaseReady()) {
    const isSuper = isSuperAdminPhone(phone);
    const user = await prisma.user.create({
      data: {
        phoneNumber: phone,
        phoneVerified: true,
        locale: 'fa',
        timezone: 'Asia/Tehran',
        platformRole: isSuper ? 'SUPER_ADMIN' : 'USER',
      },
    });
    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      name: user.name,
      phoneVerified: user.phoneVerified,
      timezone: user.timezone,
      locale: user.locale,
      platformRole: user.platformRole,
    };
  }
  const mem = findOrCreateUserByPhoneInMemory(phone);
  return {
    id: mem.id,
    phoneNumber: mem.phoneNumber,
    phoneVerified: mem.phoneVerified,
    name: mem.name,
    timezone: mem.timezone,
    locale: mem.locale,
    platformRole: mem.platformRole,
  };
}

async function markPhoneVerified(phone: string): Promise<AppUser | null> {
  if (!(await isDatabaseReady())) {
    const mem = findOrCreateUserByPhoneInMemory(phone);
    return {
      id: mem.id,
      phoneNumber: mem.phoneNumber,
      name: mem.name,
      phoneVerified: mem.phoneVerified,
      timezone: mem.timezone,
      locale: mem.locale,
      platformRole: mem.platformRole,
    };
  }
  const user = await prisma.user.update({
    where: { phoneNumber: phone },
    data: { phoneVerified: true },
  });
  return {
    id: user.id,
    phoneNumber: user.phoneNumber,
    name: user.name,
    phoneVerified: user.phoneVerified,
    timezone: user.timezone,
    locale: user.locale,
    platformRole:
      user.platformRole === 'SUPER_ADMIN' || isSuperAdminPhone(user.phoneNumber)
        ? 'SUPER_ADMIN'
        : 'USER',
  };
}

interface StoredOtp {
  token: string;
  expiresAt: Date;
}

async function getStoredOtp(phone: string): Promise<StoredOtp | null> {
  if (await isDatabaseReady()) {
    const record = await prisma.verificationToken.findFirst({
      where: { identifier: phone },
      orderBy: { createdAt: 'desc' },
    });
    return record ? { token: record.token, expiresAt: record.expires } : null;
  }

  const record = getOtp(phone);
  return record ? { token: record.code, expiresAt: new Date(record.expires) } : null;
}

async function deleteStoredOtp(phone: string) {
  if (await isDatabaseReady()) {
    await prisma.verificationToken.deleteMany({ where: { identifier: phone } });
  } else {
    deleteOtp(phone);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPhone: string = body.phoneNumber;
    const code: string = body.code;

    if (!rawPhone || !code) {
      return NextResponse.json(
        { error: 'شماره همراه و کد تایید الزامی هستند.' },
        { status: 400 },
      );
    }

    const phone = normalizePhone(rawPhone);

    const challenge = await getStoredOtp(phone);

    if (!challenge) {
      return NextResponse.json(
        { error: 'کد تایید یافت نشد. لطفاً دوباره درخواست دهید.' },
        { status: 400 },
      );
    }

    if (new Date() > challenge.expiresAt) {
      await deleteStoredOtp(phone);
      return NextResponse.json(
        { error: 'کد تایید منقضی شده است. لطفاً دوباره درخواست دهید.' },
        { status: 400 },
      );
    }

    // Verify code
    const isValid = await verifyCode(code, challenge.token);

    if (!isValid) {
      await deleteStoredOtp(phone);
      return NextResponse.json(
        { error: 'کد تایید نامعتبر است.' },
        { status: 400 },
      );
    }

    // OTP verified — find or create user
    let user = await findUserByPhone(phone);

    if (!user) {
      user = await createUser(phone);
    } else if (!user.phoneVerified) {
      user = (await markPhoneVerified(phone)) ?? { ...user, phoneVerified: true };
    }

    // Consume the challenge
    await deleteStoredOtp(phone);

    // Optional referral attribution on sign-in / sign-up
    const referralCode =
      typeof body.referralCode === 'string' ? body.referralCode.trim() : '';
    if (referralCode) {
      await applyReferralCode({ userId: user.id, referralCode }).catch(() => {});
    }

    const sessionUser = {
      id: user.id,
      phoneNumber: user.phoneNumber,
      name: user.name ?? undefined,
      phoneVerified: user.phoneVerified,
      timezone: user.timezone,
      locale: user.locale,
      platformRole: user.platformRole,
    };

    const wantsMobileTokens =
      body.clientType === 'MOBILE' ||
      body.issueTokens === true ||
      req.headers.get('x-client-type')?.toLowerCase() === 'mobile';

    // Always set HttpOnly cookie for Web callers; skip cookie when explicit MOBILE client logs in
    if (body.clientType !== 'MOBILE') {
      const token = createSessionToken(sessionUser);
      setSessionCookie(token);
    }

    let mobileTokens:
      | {
          tokenType: 'Bearer';
          accessToken: string;
          accessTokenExpiresIn: number;
          refreshToken: string;
          refreshTokenExpiresAt: string;
        }
      | undefined;

    if (wantsMobileTokens) {
      const accessToken = createAccessToken(sessionUser);
      const issuedRefresh = await issueRefreshToken({
        userId: user.id,
        deviceInfo: typeof body.deviceInfo === 'string' ? body.deviceInfo : null,
        fcmToken: typeof body.fcmToken === 'string' ? body.fcmToken : null,
      });
      mobileTokens = {
        tokenType: 'Bearer',
        accessToken,
        accessTokenExpiresIn: ACCESS_TOKEN_TTL_SECONDS,
        refreshToken: issuedRefresh.refreshToken,
        refreshTokenExpiresAt: issuedRefresh.expiresAt.toISOString(),
      };
    }

    let redirectTo = '/account';
    if (user.platformRole === 'SUPER_ADMIN') {
      redirectTo = '/admin';
    } else {
      const bizIds = await listBusinessIdsForUser(user.id).catch(() => []);
      if (bizIds.length > 0) redirectTo = '/dashboard';
    }

    return NextResponse.json(
      {
        success: true,
        message: 'ورود با موفقیت انجام شد.',
        redirectTo,
        user: {
          id: user.id,
          phoneNumber: user.phoneNumber,
          name: user.name,
          phoneVerified: user.phoneVerified,
          timezone: user.timezone,
          locale: user.locale,
          platformRole: user.platformRole,
        },
        ...(mobileTokens ?? {}),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('verify-otp error:', err);
    return NextResponse.json(
      { error: 'خطا در تایید کد.' },
      { status: 500 },
    );
  }
}

async function verifyCode(code: string, hash: string): Promise<boolean> {
  // For in-memory store, token IS the plain code
  if (!(await isDatabaseReady())) {
    return code === hash;
  }
  // For database, compare hashes
  const encoder = new TextEncoder();
  const data = encoder.encode(code + getAuthSecret());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const computedHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return computedHash === hash;
}
