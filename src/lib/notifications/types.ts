// src/lib/notifications/types.ts
// Shared types for Phase P3-3 Multi-Channel Notification Router & Outbox.

export type NotificationChannelValue = 'SMS' | 'PUSH' | 'TELEGRAM' | 'IN_APP' | 'EMAIL'

export type NotificationEventTypeValue =
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_REMINDER'
  | 'PAYMENT_SUCCEEDED'
  | 'CHAT_MESSAGE'
  | 'MEMBERSHIP_EXPIRING'

export const NOTIFICATION_CHANNELS: NotificationChannelValue[] = [
  'SMS',
  'PUSH',
  'TELEGRAM',
  'IN_APP',
  'EMAIL',
]

export const NOTIFICATION_EVENT_TYPES: NotificationEventTypeValue[] = [
  'BOOKING_CREATED',
  'BOOKING_CONFIRMED',
  'BOOKING_CANCELLED',
  'BOOKING_RESCHEDULED',
  'BOOKING_REMINDER',
  'PAYMENT_SUCCEEDED',
  'CHAT_MESSAGE',
  'MEMBERSHIP_EXPIRING',
]

/** Channels that are on when the user has never expressed a preference. */
export const DEFAULT_ENABLED_CHANNELS: Record<
  NotificationEventTypeValue,
  NotificationChannelValue[]
> = {
  BOOKING_CREATED: ['SMS', 'IN_APP'],
  BOOKING_CONFIRMED: ['SMS', 'IN_APP'],
  BOOKING_CANCELLED: ['SMS', 'IN_APP'],
  BOOKING_RESCHEDULED: ['SMS', 'IN_APP'],
  BOOKING_REMINDER: ['SMS', 'IN_APP'],
  PAYMENT_SUCCEEDED: ['SMS', 'IN_APP'],
  CHAT_MESSAGE: ['IN_APP'],
  MEMBERSHIP_EXPIRING: ['SMS', 'IN_APP'],
}

export interface NotificationRecipient {
  userId?: string | null
  phone?: string | null
  name?: string | null
}

export interface EnqueueNotificationInput {
  eventType: NotificationEventTypeValue
  recipients: NotificationRecipient[]
  title: string
  body: string
  href?: string | null
  /** Stable key so retries and duplicate webhooks never fan out twice. */
  idempotencyKey: string
  /** Force a channel set, bypassing stored preferences (used by tests/support). */
  channels?: NotificationChannelValue[]
  /** Extra fields for the dispatcher (e.g. bookingId for deep links). */
  data?: Record<string, unknown>
}

export interface EnqueueResult {
  created: number
  skipped: number
  channels: NotificationChannelValue[]
}

export interface OutboxRowView {
  id: string
  userId: string | null
  channel: NotificationChannelValue
  eventType: string
  status: 'PENDING' | 'SENT' | 'FAILED'
  attempts: number
  nextRetryAt: Date | null
  idempotencyKey: string
  createdAt: Date
  updatedAt: Date
}

export interface DispatchSummary {
  processed: number
  sent: number
  failed: number
  retried: number
  byChannel: Record<string, { sent: number; failed: number }>
}

export interface InAppNotificationView {
  id: string
  eventType: string
  title: string
  body: string
  href: string | null
  readAt: Date | null
  createdAt: Date
}

export interface PreferenceCell {
  eventType: NotificationEventTypeValue
  channel: NotificationChannelValue
  isEnabled: boolean
  isDefault: boolean
}
