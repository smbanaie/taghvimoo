// src/app/settings/notifications/page.tsx
// Phase P3-3 — notification centre: in-app inbox + per-event channel matrix.
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { BellRing, CheckCheck, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

type Channel = 'SMS' | 'PUSH' | 'TELEGRAM' | 'IN_APP' | 'EMAIL'
type EventType =
  | 'BOOKING_CREATED'
  | 'BOOKING_CONFIRMED'
  | 'BOOKING_CANCELLED'
  | 'BOOKING_RESCHEDULED'
  | 'BOOKING_REMINDER'
  | 'PAYMENT_SUCCEEDED'
  | 'CHAT_MESSAGE'
  | 'MEMBERSHIP_EXPIRING'

interface InboxItem {
  id: string
  eventType: string
  title: string
  body: string
  href: string | null
  readAt: string | null
  createdAt: string
}

interface PreferenceCell {
  eventType: EventType
  channel: Channel
  isEnabled: boolean
  isDefault: boolean
}

const CHANNELS: Channel[] = ['IN_APP', 'SMS', 'TELEGRAM', 'PUSH', 'EMAIL']
const EVENT_TYPES: EventType[] = [
  'BOOKING_CREATED',
  'BOOKING_CONFIRMED',
  'BOOKING_CANCELLED',
  'BOOKING_RESCHEDULED',
  'BOOKING_REMINDER',
  'PAYMENT_SUCCEEDED',
  'CHAT_MESSAGE',
  'MEMBERSHIP_EXPIRING',
]

function formatWhen(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

export default function NotificationSettingsPage() {
  const [items, setItems] = useState<InboxItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [cells, setCells] = useState<PreferenceCell[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [marking, setMarking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [unauthorized, setUnauthorized] = useState(false)

  const load = useCallback(async () => {
    const [inboxRes, prefsRes] = await Promise.all([
      fetch('/api/v1/notifications?limit=50', { credentials: 'include' }),
      fetch('/api/v1/notifications/preferences', { credentials: 'include' }),
    ])

    if (inboxRes.status === 401 || prefsRes.status === 401) {
      setUnauthorized(true)
      return
    }

    const inbox = await inboxRes.json().catch(() => ({}))
    if (inboxRes.ok) {
      setItems(Array.isArray(inbox.items) ? inbox.items : [])
      setUnreadCount(typeof inbox.unreadCount === 'number' ? inbox.unreadCount : 0)
    } else {
      setError(inbox.error || fa.common.error)
    }

    const prefs = await prefsRes.json().catch(() => ({}))
    if (prefsRes.ok) {
      setCells(Array.isArray(prefs.cells) ? prefs.cells : [])
    }
  }, [])

  useEffect(() => {
    load().finally(() => setLoading(false))
  }, [load])

  const cellMap = useMemo(() => {
    const map = new Map<string, PreferenceCell>()
    for (const cell of cells) map.set(`${cell.eventType}:${cell.channel}`, cell)
    return map
  }, [cells])

  const toggle = (eventType: EventType, channel: Channel) => {
    setCells((current) => {
      const key = `${eventType}:${channel}`
      const existing = current.find((c) => `${c.eventType}:${c.channel}` === key)
      if (!existing) return current
      return current.map((c) =>
        `${c.eventType}:${c.channel}` === key
          ? { ...c, isEnabled: !c.isEnabled, isDefault: false }
          : c,
      )
    })
    setNotice(null)
  }

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/notifications/preferences', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferences: cells.map((cell) => ({
            eventType: cell.eventType,
            channel: cell.channel,
            isEnabled: cell.isEnabled,
          })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || fa.common.error)
        return
      }
      setCells(Array.isArray(data.cells) ? data.cells : cells)
      setNotice(fa.notifications.saved)
    } catch {
      setError(fa.common.error)
    } finally {
      setSaving(false)
    }
  }

  const markAllRead = async () => {
    if (marking) return
    setMarking(true)
    try {
      const res = await fetch('/api/v1/notifications/read', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setUnreadCount(typeof data.unreadCount === 'number' ? data.unreadCount : 0)
        setItems((current) =>
          current.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })),
        )
      }
    } finally {
      setMarking(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-8 text-center text-sm text-slate-500">
        {fa.common.loading}
      </div>
    )
  }

  if (unauthorized) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center" data-testid="notifications-unauthorized">
        <p className="text-sm text-slate-600">{fa.chat.loginRequired}</p>
        <Link href="/auth" className="mt-3 inline-block text-primary hover:underline">
          {fa.chat.goToLogin}
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8" data-testid="notifications-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">{fa.notifications.nav}</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.notifications.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.notifications.subtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary"
            data-testid="notifications-unread-count"
          >
            {toPersianDigits(String(unreadCount))} {fa.notifications.unread}
          </span>
          <Button
            type="button"
            variant="outline"
            onClick={markAllRead}
            disabled={marking || unreadCount === 0}
            data-testid="notifications-mark-all"
          >
            <CheckCheck className="me-1 h-4 w-4" aria-hidden />
            {marking ? fa.notifications.markingRead : fa.notifications.markAllRead}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      ) : null}

      <section className="surface overflow-hidden">
        <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <BellRing className="h-4 w-4 text-primary" aria-hidden />
          <h2 className="text-sm font-semibold text-slate-800">{fa.notifications.title}</h2>
        </header>
        <div className="divide-y divide-slate-100" data-testid="notifications-list">
          {items.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">{fa.notifications.empty}</p>
          ) : (
            items.map((item) => (
              <article
                key={item.id}
                className={`flex flex-col gap-1 px-4 py-3 ${
                  item.readAt ? '' : 'bg-primary/5'
                }`}
                data-testid="notification-item"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                  <span className="text-[11px] text-slate-400">
                    {formatWhen(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs leading-6 text-slate-600">{item.body}</p>
                {item.href ? (
                  <Link
                    href={item.href}
                    className="text-xs text-primary hover:underline"
                  >
                    {fa.notifications.nav}
                  </Link>
                ) : null}
              </article>
            ))
          )}
        </div>
      </section>

      <section className="surface overflow-x-auto">
        <header className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-800">
            {fa.notifications.preferencesTitle}
          </h2>
          <p className="mt-1 text-xs text-slate-500">{fa.notifications.preferencesSubtitle}</p>
        </header>
        <table className="w-full text-start text-sm" data-testid="notification-preferences">
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-500">
              <th className="px-4 py-2 text-start font-medium">
                {fa.notifications.eventColumn}
              </th>
              {CHANNELS.map((channel) => (
                <th key={channel} className="px-3 py-2 text-center font-medium">
                  {fa.notifications.channelLabels[channel]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {EVENT_TYPES.map((eventType) => (
              <tr key={eventType}>
                <td className="px-4 py-2 text-xs text-slate-700">
                  {fa.notifications.eventLabels[eventType]}
                </td>
                {CHANNELS.map((channel) => {
                  const cell = cellMap.get(`${eventType}:${channel}`)
                  const checked = cell?.isEnabled ?? false
                  return (
                    <td key={channel} className="px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--primary)]"
                        checked={checked}
                        onChange={() => toggle(eventType, channel)}
                        aria-label={`${fa.notifications.eventLabels[eventType]} — ${fa.notifications.channelLabels[channel]}`}
                        data-testid={`pref-${eventType}-${channel}`}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-4 py-3">
          <Button type="button" onClick={save} disabled={saving} data-testid="notifications-save">
            <Save className="me-1 h-4 w-4" aria-hidden />
            {saving ? fa.notifications.saving : fa.notifications.save}
          </Button>
        </div>
      </section>
    </div>
  )
}
