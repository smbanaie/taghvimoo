// src/lib/notifications/preferences.ts
// Phase P3-3 — per-user channel preferences per notification event type.
//
// Resolution rules:
//  - A missing row means "use the platform default" (DEFAULT_ENABLED_CHANNELS).
//  - An explicit row always wins, whether it enables or disables a channel.
//  - TELEGRAM only resolves when the recipient actually has a Telegram chat id.
//  - PUSH/EMAIL are off by default until a device token / address exists.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { getNotificationMemState } from './store'
import {
  DEFAULT_ENABLED_CHANNELS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENT_TYPES,
  type NotificationChannelValue,
  type NotificationEventTypeValue,
  type PreferenceCell,
} from './types'

export interface PreferenceEntry {
  eventType: NotificationEventTypeValue
  channel: NotificationChannelValue
  isEnabled: boolean
}

export interface ResolveContext {
  hasTelegram?: boolean
  hasPush?: boolean
  hasEmail?: boolean
}

function defaultChannelsFor(
  eventType: NotificationEventTypeValue,
): NotificationChannelValue[] {
  return DEFAULT_ENABLED_CHANNELS[eventType] ?? ['IN_APP']
}

function applyOverrides(
  base: NotificationChannelValue[],
  overrides: Array<{ channel: NotificationChannelValue; isEnabled: boolean }>,
): NotificationChannelValue[] {
  const enabled = new Set(base)
  for (const override of overrides) {
    if (override.isEnabled) enabled.add(override.channel)
    else enabled.delete(override.channel)
  }
  return Array.from(enabled)
}

function filterAvailable(
  channels: NotificationChannelValue[],
  context: ResolveContext,
): NotificationChannelValue[] {
  return channels.filter((channel) => {
    if (channel === 'TELEGRAM') return context.hasTelegram === true
    if (channel === 'PUSH') return context.hasPush === true
    if (channel === 'EMAIL') return context.hasEmail === true
    return true
  })
}

/** Channels that should be delivered for this user + event. */
export async function resolveChannels(
  userId: string | null,
  eventType: NotificationEventTypeValue,
  context: ResolveContext = {},
): Promise<NotificationChannelValue[]> {
  const base = defaultChannelsFor(eventType)

  if (!userId) {
    // Guest recipients (phone-only bookings) always get SMS + nothing else.
    return filterAvailable(base, context)
  }

  if (!(await isDatabaseReady())) {
    const prefs = getNotificationMemState().preferences
    const overrides: Array<{ channel: NotificationChannelValue; isEnabled: boolean }> = []
    for (const channel of NOTIFICATION_CHANNELS) {
      const value = prefs.get(`${userId}:${eventType}:${channel}`)
      if (typeof value === 'boolean') overrides.push({ channel, isEnabled: value })
    }
    return filterAvailable(applyOverrides(base, overrides), context)
  }

  const rows = await prisma.notificationPreference.findMany({
    where: { userId, eventType },
    select: { channel: true, isEnabled: true },
  })
  return filterAvailable(
    applyOverrides(
      base,
      rows.map((row) => ({
        channel: row.channel as NotificationChannelValue,
        isEnabled: row.isEnabled,
      })),
    ),
    context,
  )
}

/** Full event × channel matrix for the settings screen. */
export async function listPreferenceMatrix(
  userId: string,
): Promise<PreferenceCell[]> {
  const stored = new Map<string, boolean>()

  if (!(await isDatabaseReady())) {
    const prefs = getNotificationMemState().preferences
    for (const [key, value] of Array.from(prefs.entries())) {
      const [owner, eventType, channel] = key.split(':')
      if (owner === userId) stored.set(`${eventType}:${channel}`, value)
    }
  } else {
    const rows = await prisma.notificationPreference.findMany({
      where: { userId },
      select: { eventType: true, channel: true, isEnabled: true },
    })
    for (const row of rows) {
      stored.set(`${row.eventType}:${row.channel}`, row.isEnabled)
    }
  }

  const cells: PreferenceCell[] = []
  for (const eventType of NOTIFICATION_EVENT_TYPES) {
    const defaults = new Set(defaultChannelsFor(eventType))
    for (const channel of NOTIFICATION_CHANNELS) {
      const key = `${eventType}:${channel}`
      const storedValue = stored.get(key)
      cells.push({
        eventType,
        channel,
        isEnabled:
          typeof storedValue === 'boolean' ? storedValue : defaults.has(channel),
        isDefault: typeof storedValue !== 'boolean',
      })
    }
  }
  return cells
}

/** Replace the stored preference rows for the given cells. */
export async function setPreferences(
  userId: string,
  entries: PreferenceEntry[],
): Promise<PreferenceCell[]> {
  if (!(await isDatabaseReady())) {
    const prefs = getNotificationMemState().preferences
    for (const entry of entries) {
      prefs.set(`${userId}:${entry.eventType}:${entry.channel}`, entry.isEnabled)
    }
    return listPreferenceMatrix(userId)
  }

  await prisma.$transaction(
    entries.map((entry) =>
      prisma.notificationPreference.upsert({
        where: {
          userId_channel_eventType: {
            userId,
            channel: entry.channel,
            eventType: entry.eventType,
          },
        },
        create: {
          userId,
          channel: entry.channel,
          eventType: entry.eventType,
          isEnabled: entry.isEnabled,
        },
        update: { isEnabled: entry.isEnabled },
      }),
    ),
  )

  return listPreferenceMatrix(userId)
}
