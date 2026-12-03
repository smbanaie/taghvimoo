// src/app/account/inbox/page.tsx
// Phase P3-2 — Customer-facing inbox: threads with every business, plus a
// form to start a new conversation.
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChatThreadPanel } from '@/components/chat/thread-panel'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessOption {
  id: string
  name: string
}

interface ThreadItem {
  id: string
  businessName: string
  lastMessage: { body: string; createdAt: string } | null
  unreadCount: number
  lastMessageAt: string
}

function formatRelative(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

export default function CustomerInboxPage() {
  const [threads, setThreads] = useState<ThreadItem[]>([])
  const [selectedThreadId, setSelectedThreadId] = useState('')
  const [businesses, setBusinesses] = useState<BusinessOption[]>([])
  const [businessId, setBusinessId] = useState('')
  const [firstMessage, setFirstMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unauthorized, setUnauthorized] = useState(false)

  const loadThreads = useCallback(async () => {
    const res = await fetch('/api/v1/chat/threads', { credentials: 'include' })
    if (res.status === 401) {
      setUnauthorized(true)
      return
    }
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در دریافت گفتگوها.')
      return
    }
    setError(null)
    const list: ThreadItem[] = Array.isArray(data.threads) ? data.threads : []
    setThreads(list)
    setSelectedThreadId((current) =>
      current && list.some((t) => t.id === current) ? current : list[0]?.id || '',
    )
  }, [])

  useEffect(() => {
    Promise.all([
      loadThreads(),
      fetch('/api/v1/marketplace/search?limit=50', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : { businesses: [] }))
        .then((data) => {
          const list: BusinessOption[] = Array.isArray(data.businesses)
            ? data.businesses
            : []
          setBusinesses(list)
          if (list.length > 0) setBusinessId(list[0].id)
        })
        .catch(() => undefined),
    ]).finally(() => setLoading(false))
  }, [loadThreads])

  const startConversation = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!businessId || starting) return
    setStarting(true)
    setError(null)
    try {
      const res = await fetch('/api/v1/chat/threads', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessId, body: firstMessage.trim() || undefined }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'شروع گفتگو ناموفق بود.')
        return
      }
      setFirstMessage('')
      await loadThreads()
      if (data.thread?.id) setSelectedThreadId(data.thread.id)
    } catch {
      setError('شروع گفتگو ناموفق بود.')
    } finally {
      setStarting(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl p-8 text-center text-sm text-slate-500">
        در حال بارگذاری...
      </div>
    )
  }

  if (unauthorized) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <p className="text-sm text-slate-600">{fa.chat.loginRequired}</p>
        <Link href="/auth?next=/account/inbox" className="mt-3 inline-block text-primary hover:underline">
          {fa.chat.goToLogin}
        </Link>
      </div>
    )
  }

  const totalUnread = threads.reduce((sum, t) => sum + t.unreadCount, 0)

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8" data-testid="customer-inbox">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow">{fa.chat.myInbox}</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.chat.customerTitle}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.chat.customerSubtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
            {toPersianDigits(String(totalUnread))} {fa.chat.unread}
          </span>
          <Link href="/account" className="text-sm font-medium text-slate-700 hover:text-primary hover:underline">
            نوبت‌های من
          </Link>
          <Link href="/" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            بازگشت به صفحهٔ اصلی
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={startConversation}
        className="surface flex flex-col gap-3 p-4 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <label className="mb-1 block text-xs font-medium text-slate-600">
            {fa.chat.chooseBusiness}
          </label>
          <select
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
            className="field"
            data-testid="customer-start-business"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-[2]">
          <label className="mb-1 block text-xs font-medium text-slate-600">
            {fa.chat.firstMessage}
          </label>
          <input
            value={firstMessage}
            onChange={(e) => setFirstMessage(e.target.value)}
            className="field"
            placeholder={fa.chat.messagePlaceholder}
            data-testid="customer-start-message"
          />
        </div>
        <Button
          type="submit"
          disabled={starting || !businessId}
          data-testid="customer-start-btn"
        >
          <MessageSquarePlus className="me-1 h-4 w-4" aria-hidden />
          {starting ? fa.chat.sending : fa.chat.startConversation}
        </Button>
      </form>

      <div className="grid gap-5 lg:grid-cols-[20rem_1fr]">
        <div className="surface flex h-[32rem] flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto" data-testid="customer-thread-list">
            {threads.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">{fa.chat.empty}</p>
            ) : (
              threads.map((thread) => (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => setSelectedThreadId(thread.id)}
                  className={`flex w-full flex-col gap-1 border-b border-slate-100 px-4 py-3 text-start transition hover:bg-slate-50 ${
                    selectedThreadId === thread.id ? 'bg-primary/5' : ''
                  }`}
                  data-testid={`customer-thread-${thread.id}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {thread.businessName}
                    </span>
                    {thread.unreadCount > 0 ? (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white">
                        {toPersianDigits(String(thread.unreadCount))}
                      </span>
                    ) : null}
                  </div>
                  <span className="truncate text-xs text-slate-600">
                    {thread.lastMessage?.body || fa.chat.emptyMessages}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {formatRelative(thread.lastMessageAt)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {selectedThreadId ? (
          <ChatThreadPanel
            threadId={selectedThreadId}
            viewer="customer"
            onActivity={loadThreads}
          />
        ) : (
          <div className="surface grid h-[32rem] place-items-center p-8 text-center text-sm text-slate-500">
            {fa.chat.selectThread}
          </div>
        )}
      </div>
    </div>
  )
}
