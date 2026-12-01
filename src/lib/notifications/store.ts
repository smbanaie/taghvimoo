// src/lib/notifications/store.ts
// In-memory fallback for the notification router, used when PostgreSQL is
// unreachable (mirrors the tenants / bookings / notes stores).
import type {
  InAppNotificationView,
  NotificationChannelValue,
  OutboxRowView,
} from './types'

export interface MemoryOutboxRow {
  id: string
  userId: string | null
  channel: NotificationChannelValue
  eventType: string
  payload: {
    title: string
    body: string
    href?: string | null
    phone?: string | null
    telegramChatId?: string | null
    data?: Record<string, unknown>
  }
  status: 'PENDING' | 'SENT' | 'FAILED'
  attempts: number
  nextRetryAt: Date | null
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

interface NotificationMemoryState {
  outbox: Map<string, MemoryOutboxRow>
  inApp: Map<string, InAppNotificationView>
  preferences: Map<string, boolean>
}

const globalForNotifications = globalThis as unknown as {
  __ttNotificationStore?: NotificationMemoryState
}

function state(): NotificationMemoryState {
  if (!globalForNotifications.__ttNotificationStore) {
    globalForNotifications.__ttNotificationStore = {
      outbox: new Map(),
      inApp: new Map(),
      preferences: new Map(),
    }
  }
  return globalForNotifications.__ttNotificationStore
}

export function getNotificationMemState(): NotificationMemoryState {
  return state()
}

export function clearNotificationMemoryStore(): void {
  state().outbox.clear()
  state().inApp.clear()
  state().preferences.clear()
}

export function toOutboxRowView(row: MemoryOutboxRow): OutboxRowView {
  return {
    id: row.id,
    userId: row.userId,
    channel: row.channel,
    eventType: row.eventType,
    status: row.status,
    attempts: row.attempts,
    nextRetryAt: row.nextRetryAt,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}
