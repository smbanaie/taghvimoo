// src/app/api/v1/profile/route.ts
// GET   /api/v1/profile -> get current user profile
// PATCH /api/v1/profile -> update name, timezone, locale and refresh session cookie
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  createSessionToken,
  getSessionFromRequest,
  setSessionCookie,
} from '@/lib/auth/session'
import {
  findUserByIdInMemory,
  updateUserInMemory,
} from '@/lib/auth/user-store'

const profilePatchSchema = z.object({
  name: z.string().trim().max(100).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  locale: z.enum(['fa', 'en']).optional(),
})

function unauthorized() {
  return NextResponse.json(
    { error: 'برای دسترسی باید وارد شوید.' },
    { status: 401 },
  )
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  if (await isDatabaseReady()) {
    const user = await prisma.user.findUnique({
      where: { id: session.id },
      select: {
        id: true,
        phoneNumber: true,
        name: true,
        timezone: true,
        locale: true,
        phoneVerified: true,
      },
    })
    if (user) {
      return NextResponse.json({ user })
    }
  }

  const mem = findUserByIdInMemory(session.id)
  if (mem) {
    return NextResponse.json({
      user: {
        id: mem.id,
        phoneNumber: mem.phoneNumber,
        name: mem.name,
        timezone: mem.timezone,
        locale: mem.locale,
        phoneVerified: mem.phoneVerified,
      },
    })
  }

  return NextResponse.json({ user: session })
}

export async function PATCH(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) return unauthorized()

  try {
    const raw = await req.json()
    const parsed = profilePatchSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'اطلاعات ورودی نامعتبر است.' },
        { status: 400 },
      )
    }

    const patch = parsed.data

    let updatedUser = {
      id: session.id,
      phoneNumber: session.phoneNumber,
      name: patch.name !== undefined ? patch.name : session.name,
      phoneVerified: session.phoneVerified,
      timezone: patch.timezone ?? session.timezone ?? 'Asia/Tehran',
      locale: patch.locale ?? session.locale ?? 'fa',
    }

    if (await isDatabaseReady()) {
      const dbUser = await prisma.user.update({
        where: { id: session.id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name || null } : {}),
          ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
          ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
        },
        select: {
          id: true,
          phoneNumber: true,
          name: true,
          phoneVerified: true,
          timezone: true,
          locale: true,
        },
      })
      updatedUser = {
        id: dbUser.id,
        phoneNumber: dbUser.phoneNumber,
        name: dbUser.name ?? undefined,
        phoneVerified: dbUser.phoneVerified,
        timezone: dbUser.timezone,
        locale: dbUser.locale,
      }
    } else {
      const mem = updateUserInMemory(session.id, {
        ...(patch.name !== undefined ? { name: patch.name || null } : {}),
        ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
        ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
      })
      if (mem) {
        updatedUser = {
          id: mem.id,
          phoneNumber: mem.phoneNumber,
          name: mem.name ?? undefined,
          phoneVerified: mem.phoneVerified,
          timezone: mem.timezone,
          locale: mem.locale,
        }
      }
    }

    const nextToken = createSessionToken(updatedUser)
    setSessionCookie(nextToken)

    return NextResponse.json({
      success: true,
      message: 'پروفایل با موفقیت ذخیره شد.',
      user: updatedUser,
    })
  } catch (err) {
    console.error('update-profile error:', err)
    return NextResponse.json(
      { error: 'خطا در ذخیره پروفایل.' },
      { status: 500 },
    )
  }
}
