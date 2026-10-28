// src/app/api/auth/send-otp/route.ts
// POST /api/auth/send-otp
// Body: { phoneNumber: string }
// Rate limits OTP requests per phone number and IP.
import { NextRequest, NextResponse } from 'next/server';
import { getSmsAdapter } from '@/lib/sms/service';
import { prisma } from '@/lib/prisma';
import { normalizeDigits } from '@/lib/jalali/adapter';
import { setOtp } from '@/lib/auth/otp-store';

const RATE_LIMIT_WINDOW = 10 * 60 * 1000; // 10 minutes
const MAX_OTP_PER_WINDOW = 3;
const RESEND_COOLDOWN = 60 * 1000; // 60 seconds
const OTP_EXPIRY = 5 * 60 * 1000; // 5 minutes

// In-memory rate limiter
const rateLimitMap = new Map<
  string,
  { count: number; lastSent: number; firstSent: number }
>();

function getRateLimitKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = forwarded ? forwarded.split(',')[0].trim() : 'unknown';
  return ip;
}

function normalizePhone(phone: string): string {
  return normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '');
}

function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

async function storeOtp(phone: string, code: string, expiresAt: Date) {
  if (hasDatabase()) {
    const hashedCode = await hashCode(code);
    await prisma.verificationToken.upsert({
      where: { identifier: phone },
      update: {
        token: hashedCode,
        expires: expiresAt,
        createdAt: new Date(),
      },
      create: {
        identifier: phone,
        token: hashedCode,
        expires: expiresAt,
      },
    });
  } else {
    setOtp(phone, code, expiresAt.getTime());
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPhone: string = body.phoneNumber;

    if (!rawPhone) {
      return NextResponse.json(
        { error: 'شماره همراه الزامی است.' },
        { status: 400 },
      );
    }

    const phone = normalizePhone(rawPhone);

    if (!/^\+98\s?9\d{9}$/.test(phone)) {
      return NextResponse.json(
        { error: 'شماره همراه معتبر نیست.' },
        { status: 400 },
      );
    }

    // Rate limiting
    const ipKey = getRateLimitKey(req);
    const phoneKey = phone;
    const now = Date.now();

    const checkLimit = (key: string) => {
      const record = rateLimitMap.get(key);
      if (!record) return { allowed: true };

      if (now - record.firstSent > RATE_LIMIT_WINDOW) {
        rateLimitMap.set(key, { count: 1, lastSent: now, firstSent: now });
        return { allowed: true };
      }

      if (now - record.lastSent < RESEND_COOLDOWN) {
        return {
          allowed: false,
          error: `لطفاً ${Math.ceil(
            (RESEND_COOLDOWN - (now - record.lastSent)) / 1000,
          )} ثانیه دیگر تلاش کنید.`,
        };
      }

      if (record.count >= MAX_OTP_PER_WINDOW) {
        return {
          allowed: false,
          error: 'تعداد درخواست بیش از حد مجاز است. لطفاً بعداً تلاش کنید.',
        };
      }

      return { allowed: true };
    };

    const ipCheck = checkLimit(ipKey);
    if (!ipCheck.allowed) {
      return NextResponse.json({ error: ipCheck.error }, { status: 429 });
    }

    const phoneCheck = checkLimit(phoneKey);
    if (!phoneCheck.allowed) {
      return NextResponse.json({ error: phoneCheck.error }, { status: 429 });
    }

    // Generate 6-digit OTP
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(now + OTP_EXPIRY);

    await storeOtp(phone, code, expiresAt);

    // Send SMS via provider adapter (graceful if no provider configured)
    try {
      const sms = getSmsAdapter();
      const result = await sms.sendOtp(phone, code);

      if (!result.ok) {
        console.error('SMS send failed:', result.error);
      }
    } catch (smsErr) {
      // SMS provider not configured — OTP is still stored, just not delivered
      console.warn('SMS provider not configured:', smsErr);
    }

    // Update rate limit records
    const updateRecord = (key: string) => {
      const existing = rateLimitMap.get(key);
      rateLimitMap.set(key, {
        count: (existing?.count ?? 0) + 1,
        lastSent: now,
        firstSent: existing?.firstSent ?? now,
      });
    };
    updateRecord(ipKey);
    updateRecord(phoneKey);

    return NextResponse.json({
      success: true,
      message: 'کد تایید ارسال شد.',
      ...(process.env.NODE_ENV === 'development' ? { code } : {}),
    });
  } catch (err) {
    console.error('send-otp error:', err);
    return NextResponse.json(
      { error: 'خطا در ارسال کد تایید.' },
      { status: 500 },
    );
  }
}

async function hashCode(code: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(code + process.env.NEXTAUTH_SECRET);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
