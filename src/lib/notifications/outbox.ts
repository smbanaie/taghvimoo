// src/lib/notifications/outbox.ts
// Phase P3-3 — transactional outbox writer and in-app notification inbox.
//
// AGENTS.md §2.6: no SMS / Telegram / Push HTTP call may happen inside a
// request or a DB transaction. Domain code calls `enqueueNotification`, which
// only writes rows; `dispatchOutbox` delivers them later.
import { createHash } from 'crypto'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  findUserByIdInMemory,
  findUserByPhoneInMemory,
} from '@/lib/auth/user-store'
import { normalizeIranianPhone } from '@/lib/phone'
import { getNotificationMemState } from './store'
import { resolveChannels } from './preferences'
import type {
  EnqueueNotificationInput,
  EnqueueResult,
  InAppNotificationView,
  NotificationChannelValue,
} from './types'

function inAppId(dedupeKey: string): string {
  const digest = createHash('sha1').update(dedupeKey).digest('hex').slice(0, 24)
  return `ian_${digest}`
}

function recipientKey(userId: string | null, phone: string | null): string {
  if (userId) return `u:${userId}`
  if (phone) return `p:${phone}`
  return 'anonymous'
}

async function resolveRecipientUser(
  userId: string | null,
  phone: string | null,
): Promise<{
  id: string | null
  telegramChatId: string | null
  email: string | null
} | null> {
  if (!(await isDatabaseReady())) {
    const user =
      (userId ? findUserByIdInMemory(userId) : null) ??
      (phone ? findUserByPhoneInMemory(phone) : null)
    if (!user) return null
    return {
      id: user.id,
      telegramChatId: null,
      email: null,
    }
  }

  const user = userId
    ? await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, telegramChatId: true, email: true },
      })
    : phone
      ? await prisma.user.findUnique({
          where: { phoneNumber: phone },
          select: { id: true, telegramChatId: true, email: true },
        })
      : null
  if (!user) return null
  return {
    id: user.id,
    telegramChatId: user.telegramChatId,
    email: user.email,
  }
}

/**
 * Fan a domain event out to every enabled channel for every recipient.
 * Safe to call twice: each outbox row and in-app notification is keyed by
 * `idempotencyKey`, so duplicate calls are no-ops.
 */
export async function enqueueNotification(
  input: EnqueueNotificationInput,
): Promise<EnqueueResult> {
  const createdChannels = new Set<NotificationChannelValue>()
  let created = 0
  let skipped = 0

  for (const recipient of input.recipients) {
    const phone = recipient.phone ? normalizeIranianPhone(recipient.phone) : null
    if (!recipient.userId && !phone) {
      skipped += 1
      continue
    }

    const user = await resolveRecipientUser(recipient.userId ?? null, phone)
    const channels =
      input.channels ??
      (await resolveChannels(user?.id ?? null, input.eventType, {
        hasTelegram: !!user?.telegramChatId,
        hasEmail: !!user?.email,
      }))

    const key = recipientKey(user?.id ?? null, phone)

    for (const channel of channels) {
      if (channel === 'IN_APP' && !user?.id) {
        skipped += 1
        continue
      }
      if (channel === 'SMS' && !phone) {
        skipped += 1
        continue
      }
      if (channel === 'TELEGRAM' && !user?.telegramChatId) {
        skipped += 1
        continue
      }

      const idempotencyKey = `${input.idempotencyKey}:${key}:${channel}`
      const payload = {
        title: input.title,
        body: input.body,
        href: input.href ?? null,
        phone,
        telegramChatId: user?.telegramChatId ?? null,
        data: input.data ?? {},
      }

      if (!(await isDatabaseReady())) {
        const state = getNotificationMemState()
        if (state.outbox.has(idempotencyKey)) {
          skipped += 1
          continue
        }
        const now = new Date()
        state.outbox.set(idempotencyKey, {
          id: `obx_${inAppId(idempotencyKey)}`,
          userId: user?.id ?? null,
          channel,
          eventType: input.eventType,
          payload,
          status: 'PENDING',
          attempts: 0,
          nextRetryAt: null,
          idempotencyKey,
          createdAt: now,
          updatedAt: now,
        })
        if (channel === 'IN_APP' && user?.id) {
          const id = inAppId(idempotencyKey)
          if (!state.inApp.has(id)) {
            state.inApp.set(id, {
              id,
              eventType: input.eventType,
              title: input.title,
              body: input.body,
              href: input.href ?? null,
              readAt: null,
              createdAt: now,
            })
          }
        }
        created += 1
        createdChannels.add(channel)
        continue
      }

      const existing = await prisma.notificationOutbox.findUnique({
        where: { idempotencyKey },
        select: { id: true },
      })
      if (existing) {
        skipped += 1
        continue
      }

      try {
        await prisma.notificationOutbox.create({
          data: {
            userId: user?.id ?? null,
            channel,
            eventType: input.eventType,
            payloadJson: payload as unknown as Prisma.InputJsonValue,
            idempotencyKey,
          },
        })
        if (channel === 'IN_APP' && user?.id) {
          const id = inAppId(idempotencyKey)
          await prisma.inAppNotification.upsert({
            where: { id },
            create: {
              id,
              userId: user.id,
              eventType: input.eventType,
              title: input.title,
              body: input.body,
              href: input.href ?? null,
            },
            update: {},
          })
        }
        created += 1
        createdChannels.add(channel)
      } catch {
        // Unique violation = already enqueued by a concurrent request.
        skipped += 1
      }
    }
  }

  return {
    created,
    skipped,
    channels: Array.from(createdChannels),
  }
}

// ============================================================
// In-app inbox
// ============================================================

export async function listInAppNotifications(
  userId: string,
  options: { limit?: number; unreadOnly?: boolean } = {},
): Promise<{ items: InAppNotificationView[]; unreadCount: number }> {
  const limit = Math.min(100, Math.max(1, options.limit ?? 30))

  if (!(await isDatabaseReady())) {
    const rows = Array.from(getNotificationMemState().inApp.values())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    const unreadCount = rows.filter((row) => row.readAt === null).length
    return {
      items: rows
        .filter((row) => (options.unreadOnly ? row.readAt === null : true))
        .slice(0, limit),
      unreadCount,
    }
  }

  const [rows, unreadCount] = await Promise.all([
    prisma.inAppNotification.findMany({
      where: { userId, ...(options.unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: {
        id: true,
        eventType: true,
        title: true,
        body: true,
        href: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.inAppNotification.count({ where: { userId, readAt: null } }),
  ])

  return { items: rows, unreadCount }
}

export async function markInAppNotificationsRead(
  userId: string,
  ids?: string[],
): Promise<{ updated: number; unreadCount: number }> {
  if (!(await isDatabaseReady())) {
    const state = getNotificationMemState()
    let updated = 0
    for (const row of Array.from(state.inApp.values())) {
      if (row.readAt) continue
      if (ids && ids.length > 0 && !ids.includes(row.id)) continue
      row.readAt = new Date()
      updated += 1
    }
    const unreadCount = Array.from(state.inApp.values()).filter(
      (row) => row.readAt === null,
    ).length
    return { updated, unreadCount }
  }

  const result = await prisma.inAppNotification.updateMany({
    where: {
      userId,
      readAt: null,
      ...(ids && ids.length > 0 ? { id: { in: ids } } : {}),
    },
    data: { readAt: new Date() },
  })
  const unreadCount = await prisma.inAppNotification.count({
    where: { userId, readAt: null },
  })
  return { updated: result.count, unreadCount }
}
