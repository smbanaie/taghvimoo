// src/components/chat/thread-panel.tsx
// Shared real-time chat panel used by the staff inbox and the customer inbox.
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { CalendarClock, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

type Viewer = 'staff' | 'customer'

interface BookingCard {
  id: string
  title: string
  jalaliDate: string
  timeLabel: string
  status: string
}

interface ThreadView {
  id: string
  businessId: string
  businessName: string
  customerName: string
  customerPhone: string
  booking: BookingCard | null
  unreadCount: number
}

interface MessageView {
  id: string
  senderName: string
  senderType: 'CUSTOMER' | 'STAFF' | 'SYSTEM'
  body: string
  createdAt: string
}

const STATUS_LABELS: Record<string, string> = {
  confirmed: 'تأیید شده',
  pending: 'در انتظار',
  PENDING_APPROVAL: 'در انتظار تأیید',
  cancelled: 'لغو شده',
  rejected: 'رد شده',
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

export function ChatThreadPanel({
  threadId,
  viewer,
  onActivity,
}: {
  threadId: string
  viewer: Viewer
  onActivity?: () => void
}) {
  const [thread, setThread] = useState<ThreadView | null>(null)
  const [messages, setMessages] = useState<MessageView[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unauthorized, setUnauthorized] = useState(false)
  const listRef = useRef<HTMLDivElement | null>(null)
  const onActivityRef = useRef(onActivity)
  onActivityRef.current = onActivity
  const notifiedRef = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(
        `/api/v1/chat/threads/${threadId}?as=${viewer}`,
        { credentials: 'include' },
      )
      if (res.status === 401) {
        setUnauthorized(true)
        return
      }
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در دریافت گفتگو.')
        return
      }
      setUnauthorized(false)
      setError(null)
      setThread(data.thread)
      setMessages(Array.isArray(data.messages) ? data.messages : [])
      // Opening a thread clears its unread badge server-side; refresh the list once.
      if (!notifiedRef.current) {
        notifiedRef.current = true
        onActivityRef.current?.()
      }
    } catch {
      setError('خطا در ارتباط با سرور.')
    } finally {
      setLoading(false)
    }
  }, [threadId, viewer])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    notifiedRef.current = false
  }, [threadId])

  // Real-time updates via SSE, with a polling fallback if the stream fails.
  useEffect(() => {
    let source: EventSource | null = null
    let poll: ReturnType<typeof setInterval> | null = null

    const startPolling = () => {
      if (poll) return
      poll = setInterval(load, 5000)
    }

    try {
      source = new EventSource(
        `/api/v1/chat/threads/${threadId}/stream?as=${viewer}`,
      )
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data)
          if (payload.type === 'messages' && Array.isArray(payload.messages)) {
            setMessages((current) => {
              const seen = new Set(current.map((m) => m.id))
              const fresh = payload.messages.filter(
                (m: MessageView) => !seen.has(m.id),
              )
              return fresh.length > 0 ? [...current, ...fresh] : current
            })
            onActivityRef.current?.()
          }
          if (payload.type === 'state' && typeof payload.unreadCount === 'number') {
            setThread((current) =>
              current ? { ...current, unreadCount: payload.unreadCount } : current,
            )
          }
        } catch {
          // ignore malformed frames
        }
      }
      source.onerror = () => {
        source?.close()
        source = null
        startPolling()
      }
    } catch {
      startPolling()
    }

    return () => {
      source?.close()
      if (poll) clearInterval(poll)
    }
  }, [threadId, viewer, load])

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages.length])

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    const body = input.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    try {
      const res = await fetch(`/api/v1/chat/threads/${threadId}/messages`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, as: viewer }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'ارسال پیام ناموفق بود.')
        return
      }
      setMessages((current) =>
        current.some((m) => m.id === data.message.id)
          ? current
          : [...current, data.message],
      )
      setInput('')
      onActivityRef.current?.()
    } catch {
      setError('ارسال پیام ناموفق بود.')
    } finally {
      setSending(false)
    }
  }

  if (unauthorized) {
    return (
      <div className="surface p-8 text-center text-sm text-slate-600">
        <p>{fa.chat.loginRequired}</p>
        <Link href="/auth" className="mt-3 inline-block text-primary hover:underline">
          {fa.chat.goToLogin}
        </Link>
      </div>
    )
  }

  if (loading && !thread) {
    return (
      <div className="surface p-8 text-center text-sm text-slate-500">
        در حال بارگذاری گفتگو...
      </div>
    )
  }

  const myType = viewer === 'staff' ? 'STAFF' : 'CUSTOMER'

  return (
    <div className="surface flex h-[34rem] flex-col" data-testid="chat-thread-panel">
      <div className="border-b border-slate-100 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {viewer === 'staff' ? thread?.customerName : thread?.businessName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500" dir="ltr">
              {thread?.customerPhone}
            </p>
          </div>
          {thread?.unreadCount ? (
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
              {toPersianDigits(String(thread.unreadCount))} {fa.chat.unread}
            </span>
          ) : null}
        </div>

        {thread?.booking ? (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
            data-testid="chat-booking-card"
          >
            <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden />
            <span className="font-medium">{thread.booking.title}</span>
            <span className="text-slate-400">•</span>
            <span>{toPersianDigits(thread.booking.jalaliDate)}</span>
            <span>{toPersianDigits(thread.booking.timeLabel)}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-600">
              {STATUS_LABELS[thread.booking.status] || thread.booking.status}
            </span>
          </div>
        ) : null}
      </div>

      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto bg-slate-50/60 px-4 py-4"
        data-testid="chat-messages"
      >
        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {fa.chat.emptyMessages}
          </p>
        ) : (
          messages.map((message) => {
            const mine = message.senderType === myType
            return (
              <div
                key={message.id}
                className={`flex ${mine ? 'justify-start' : 'justify-end'}`}
                data-testid="chat-message"
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm shadow-sm ${
                    mine
                      ? 'bg-primary text-white'
                      : 'border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <p className="mb-1 text-[11px] opacity-80">
                    {message.senderName} · {formatTime(message.createdAt)}
                  </p>
                  <p className="whitespace-pre-wrap leading-6">{message.body}</p>
                </div>
              </div>
            )
          })
        )}
      </div>

      {error ? (
        <p
          className="border-t border-red-100 bg-red-50 px-4 py-2 text-xs text-red-700"
          data-testid="chat-error"
        >
          {error}
        </p>
      ) : null}

      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-100 p-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={fa.chat.messagePlaceholder}
          rows={2}
          maxLength={4000}
          className="field min-h-[2.75rem] flex-1 resize-none"
          data-testid="chat-message-input"
        />
        <Button
          type="submit"
          disabled={sending || !input.trim()}
          data-testid="chat-send-btn"
        >
          <Send className="me-1 h-4 w-4" aria-hidden />
          {sending ? fa.chat.sending : fa.chat.send}
        </Button>
      </form>
    </div>
  )
}
