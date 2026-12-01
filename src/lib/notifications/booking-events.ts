// src/lib/notifications/booking-events.ts
// Phase P3-3 — booking lifecycle notifications.
//
// These helpers only enqueue outbox rows (AGENTS.md §2.6); delivery happens in
// the dispatcher. They never throw: a notification failure must not fail a
// booking mutation.
import { fa } from '@/lib/translations/fa'
import { getBusinessById } from '@/lib/tenants/repository'
import { enqueueNotification } from './outbox'
import type { EnqueueResult } from './types'

export interface BookingNotificationContext {
  bookingId: string
  businessId?: string | null
  customerUserId?: string | null
  customerPhone: string
  customerName: string
  eventTitle: string
  jalaliDate: string
  timeLabel: string
}

export interface RescheduleNotificationContext extends BookingNotificationContext {
  previousJalaliDate: string
  previousTimeLabel: string
}

const messages = fa.notifications.messages

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    values[key] !== undefined ? values[key] : match,
  )
}

async function ownerUserId(businessId?: string | null): Promise<string | null> {
  if (!businessId) return null
  try {
    const business = await getBusinessById(businessId)
    return business?.ownerId ?? null
  } catch {
    return null
  }
}

async function safeEnqueue(
  run: () => Promise<EnqueueResult>,
): Promise<EnqueueResult | null> {
  try {
    return await run()
  } catch (err) {
    console.error('notification enqueue failed:', err)
    return null
  }
}

export async function notifyBookingConfirmed(
  ctx: BookingNotificationContext,
): Promise<void> {
  const owner = await ownerUserId(ctx.businessId)
  await safeEnqueue(() =>
    enqueueNotification({
      eventType: 'BOOKING_CONFIRMED',
      idempotencyKey: `booking-confirmed:${ctx.bookingId}`,
      title: messages.titleConfirmed,
      body: fill(messages.bookingConfirmed, {
        name: ctx.customerName,
        title: ctx.eventTitle,
        date: ctx.jalaliDate,
        time: ctx.timeLabel,
      }),
      href: `/dashboard/bookings`,
      data: { bookingId: ctx.bookingId, businessId: ctx.businessId ?? null },
      recipients: [
        { userId: ctx.customerUserId ?? null, phone: ctx.customerPhone, name: ctx.customerName },
        ...(owner
          ? [
              {
                userId: owner,
                name: null,
                phone: null,
              },
            ]
          : []),
      ],
    }),
  )
}

export async function notifyBookingCancelled(
  ctx: BookingNotificationContext,
): Promise<void> {
  const owner = await ownerUserId(ctx.businessId)
  await safeEnqueue(() =>
    enqueueNotification({
      eventType: 'BOOKING_CANCELLED',
      idempotencyKey: `booking-cancelled:${ctx.bookingId}:${ctx.jalaliDate}:${ctx.timeLabel}`,
      title: messages.titleCancelled,
      body: fill(messages.bookingCancelled, {
        name: ctx.customerName,
        title: ctx.eventTitle,
        date: ctx.jalaliDate,
        time: ctx.timeLabel,
      }),
      href: `/dashboard/bookings`,
      data: { bookingId: ctx.bookingId, businessId: ctx.businessId ?? null },
      recipients: [
        { userId: ctx.customerUserId ?? null, phone: ctx.customerPhone, name: ctx.customerName },
        ...(owner
          ? [
              {
                userId: owner,
                name: null,
                phone: null,
              },
            ]
          : []),
      ],
    }),
  )
}

export async function notifyBookingRescheduled(
  ctx: RescheduleNotificationContext,
): Promise<void> {
  await safeEnqueue(() =>
    enqueueNotification({
      eventType: 'BOOKING_RESCHEDULED',
      idempotencyKey: `booking-rescheduled:${ctx.bookingId}:${ctx.jalaliDate}:${ctx.timeLabel}`,
      title: messages.titleRescheduled,
      body: fill(messages.bookingRescheduled, {
        name: ctx.customerName,
        title: ctx.eventTitle,
        oldDate: ctx.previousJalaliDate,
        oldTime: ctx.previousTimeLabel,
        newDate: ctx.jalaliDate,
        newTime: ctx.timeLabel,
      }),
      href: `/dashboard/bookings`,
      data: { bookingId: ctx.bookingId, businessId: ctx.businessId ?? null },
      recipients: [
        { userId: ctx.customerUserId ?? null, phone: ctx.customerPhone, name: ctx.customerName },
      ],
    }),
  )
}

export async function notifyOwnerNewBooking(
  ctx: BookingNotificationContext,
): Promise<void> {
  const owner = await ownerUserId(ctx.businessId)
  if (!owner) return
  await safeEnqueue(() =>
    enqueueNotification({
      eventType: 'BOOKING_CREATED',
      idempotencyKey: `booking-created:${ctx.bookingId}:owner`,
      title: messages.titleNewBooking,
      body: fill(messages.ownerNewBooking, {
        name: ctx.customerName,
        title: ctx.eventTitle,
        date: ctx.jalaliDate,
        time: ctx.timeLabel,
      }),
      href: `/dashboard/bookings`,
      data: { bookingId: ctx.bookingId, businessId: ctx.businessId ?? null },
      recipients: [{ userId: owner, name: null, phone: null }],
      channels: ['IN_APP'],
    }),
  )
}
