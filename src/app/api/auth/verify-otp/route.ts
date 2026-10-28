// src/app/api/auth/verify-otp/route.ts
// POST /api/auth/verify-otp
// Body: { phoneNumber: string, code: string }
// Verifies OTP and creates a session.
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createSessionToken, setSessionCookie } from '@/lib/auth/session';
import { normalizeDigits } from '@/lib/jalali/adapter';
import { getOtp, deleteOtp } from '@/lib/auth/otp-store';

function normalizePhone(phone: string): string {
  return normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '');
}

function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

async function findUserByPhone(phone: string) {
  if (hasDatabase()) {
    return prisma.user.findUnique({
      where: { phoneNumber: phone },
    });
  }
  return null;
}

async function createUser(phone: string) {
  if (hasDatabase()) {
    return prisma.user.create({
      data: {
        phoneNumber: phone,
        phoneVerified: true,
        locale: 'fa',
        timezone: 'Asia/Tehran',
      },
    });
  }
  return {
    id: crypto.randomUUID(),
    phoneNumber: phone,
    phoneVerified: true,
    name: null,
  };
}

async function markPhoneVerified(phone: string) {
  if (hasDatabase()) {
    return prisma.user.update({
      where: { phoneNumber: phone },
      data: { phoneVerified: true },
    });
  }
  return null;
}

async function getStoredOtp(phone: string) {
  if (hasDatabase()) {
    return prisma.verificationToken.findUnique({
      where: { identifier: phone },
    });
  }
  return getOtp(phone);
}

async function deleteStoredOtp(phone: string) {
  if (hasDatabase()) {
    await prisma.verificationToken.delete({ where: { identifier: phone } });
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

    if (new Date() > challenge.expires) {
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
      user = await markPhoneVerified(phone);
    }

    // Consume the challenge
    await deleteStoredOtp(phone);

    // Create session
    const token = createSessionToken({
      id: user.id,
      phoneNumber: user.phoneNumber,
      name: user.name ?? undefined,
      phoneVerified: user.phoneVerified,
    });
    setSessionCookie(token);

    return NextResponse.json({
      success: true,
      message: 'ورstieg با موفقیت انجام شد.',
      user: {
        id: user.id,
        phoneNumber: user.phoneNumber,
        name: user.name,
        phoneVerified: user.phoneVerified,
      },
    });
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
  if (!hasDatabase()) {
    return code === hash;
  }
  // For database, compare hashes
  const encoder = new TextEncoder();
  const data = encoder.encode(code + process.env.NEXTAUTH_SECRET!);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const computedHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  return computedHash === hash;
}
