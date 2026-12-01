// src/lib/notifications/dispatcher.ts
// Phase P3-3 — outbox worker.
//
// Drains due NotificationOutbox rows and delivers them through the matching
// adapter. Nothing here runs inside a user request: the API route and the
// `scripts/outbox-worker.mjs` cron both call `dispatchOutbox`.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getNotificationMemState, toOutboxRowView } from './store'
import type {
  DispatchSummary,
  NotificationChannelValue,
  OutboxRowView,
} from './types'

export const MAX_ATTEMPTS = 5
/** Backoff before the next attempt, indexed by the attempt that just failed. */
const RETRY_DELAY_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000]

interface DeliveryPayload {
  title?: string
  body?: string
  href?: string | null
  phone?: string | null
  telegramChatId?: string | null
}

interface DeliveryResult {
  ok: boolean
  error?: string
}

async function deliverSms(payload: DeliveryPayload): Promise<DeliveryResult> {
  if (!payload.phone) return { ok: false, error: 'missing phone' }
  try {
    const { getSmsAdapter } = await import('@/lib/sms/service')
    const adapter = getSmsAdapter()
    const result = await adapter.sendMessage(payload.phone, 'notification', {
      message: payload.body ?? '',
    })
    return result.ok
      ? { ok: true }
      : { ok: false, error: result.error || 'sms provider rejected message' }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'sms failed' }
  }
}

async function deliverTelegram(payload: DeliveryPayload): Promise<DeliveryResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) return { ok: false, error: 'telegram bot token not configured' }
  if (!payload.telegramChatId) return { ok: false, error: 'missing telegram chat id' }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: payload.telegramChatId,
        text: `${payload.title ? `${payload.title}\n` : ''}${payload.body ?? ''}`,
        disable_web_page_preview: true,
      }),
    })
    if (!res.ok) {
      return { ok: false, error: `telegram responded ${res.status}` }
    }
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'telegram failed',
    }
  }
}

async function deliver(
  channel: NotificationChannelValue,
  payload: DeliveryPayload,
): Promise<DeliveryResult> {
  switch (channel) {
    case 'IN_APP':
      // The in-app row was materialised when the notification was enqueued.
      return { ok: true }
    case 'SMS':
      return deliverSms(payload)
    case 'TELEGRAM':
      return deliverTelegram(payload)
    case 'PUSH':
      return { ok: false, error: 'push provider not configured' }
    case 'EMAIL':
      return { ok: false, error: 'email provider not configured' }
    default:
      return { ok: false, error: 'unknown channel' }
  }
}

function backoffFor(attempts: number): number {
  return RETRY_DELAY_MS[Math.min(attempts, RETRY_DELAY_MS.length - 1)]
}

function emptySummary(): DispatchSummary {
  return { processed: 0, sent: 0, failed: 0, retried: 0, byChannel: {} }
}

function record(
  summary: DispatchSummary,
  channel: string,
  outcome: 'sent' | 'failed',
): void {
  summary.byChannel[channel] ??= { sent: 0, failed: 0 }
  summary.byChannel[channel][outcome] += 1
}

/** Deliver up to `limit` due outbox rows. Returns a per-channel summary. */
export async function dispatchOutbox(
  options: { limit?: number; now?: Date } = {},
): Promise<DispatchSummary> {
  const limit = Math.min(200, Math.max(1, options.limit ?? 25))
  const now = options.now ?? new Date()
  const summary = emptySummary()

  if (!(await isDatabaseReady())) {
    const state = getNotificationMemState()
    const due = Array.from(state.outbox.values())
      .filter(
        (row) =>
          row.status === 'PENDING' &&
          (!row.nextRetryAt || row.nextRetryAt.getTime() <= now.getTime()),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit)

    for (const row of due) {
      summary.processed += 1
      const result = await deliver(row.channel, row.payload)
      row.attempts += 1
      row.updatedAt = new Date()
      if (result.ok) {
        row.status = 'SENT'
        row.nextRetryAt = null
        summary.sent += 1
        record(summary, row.channel, 'sent')
      } else if (row.attempts >= MAX_ATTEMPTS) {
        row.status = 'FAILED'
        row.nextRetryAt = null
        summary.failed += 1
        record(summary, row.channel, 'failed')
      } else {
        row.nextRetryAt = new Date(now.getTime() + backoffFor(row.attempts))
        summary.retried += 1
      }
    }
    return summary
  }

  const due = await prisma.notificationOutbox.findMany({
    where: {
      status: 'PENDING',
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
  })

  for (const row of due) {
    summary.processed += 1
    const payload = (row.payloadJson ?? {}) as DeliveryPayload
    const result = await deliver(row.channel as NotificationChannelValue, payload)
    const attempts = row.attempts + 1

    if (result.ok) {
      await prisma.notificationOutbox.updateMany({
        where: { id: row.id, status: 'PENDING' },
        data: { status: 'SENT', attempts, nextRetryAt: null },
      })
      summary.sent += 1
      record(summary, row.channel, 'sent')
      continue
    }

    const terminal = attempts >= MAX_ATTEMPTS
    await prisma.notificationOutbox.updateMany({
      where: { id: row.id, status: 'PENDING' },
      data: {
        status: terminal ? 'FAILED' : 'PENDING',
        attempts,
        nextRetryAt: terminal
          ? null
          : new Date(now.getTime() + backoffFor(attempts)),
      },
    })
    if (terminal) {
      summary.failed += 1
      record(summary, row.channel, 'failed')
    } else {
      summary.retried += 1
    }
  }

  return summary
}

/** Inspect recent outbox rows (support / diagnostics). */
export async function listRecentOutboxRows(
  options: { limit?: number; status?: 'PENDING' | 'SENT' | 'FAILED' } = {},
): Promise<OutboxRowView[]> {
  const limit = Math.min(200, Math.max(1, options.limit ?? 50))

  if (!(await isDatabaseReady())) {
    return Array.from(getNotificationMemState().outbox.values())
      .filter((row) => (options.status ? row.status === options.status : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map(toOutboxRowView)
  }

  const rows = await prisma.notificationOutbox.findMany({
    where: options.status ? { status: options.status } : {},
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return rows.map((row) => ({
    id: row.id,
    userId: row.userId,
    channel: row.channel as NotificationChannelValue,
    eventType: row.eventType,
    status: row.status,
    attempts: row.attempts,
    nextRetryAt: row.nextRetryAt,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }))
}
