// src/app/dashboard/inbox/page.tsx
// Phase P3-2 — Unified staff inbox across the selected business.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, History, Inbox, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChatThreadPanel } from '@/components/chat/thread-panel'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fa } from '@/lib/translations/fa'

interface ThreadItem {
  id: string
  customerName: string
  customerPhone: string
  lastMessage: { body: string; createdAt: string } | null
  unreadCount: number
  lastMessageAt: string
  booking: { title: string; jalaliDate: string } | null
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

export default function InboxPage() {
  const { businesses, activeBusinessId, setActiveBusinessId, loadingWorkspaces } = useWorkspace()
  const selectedBusinessId =
    activeBusinessId && businesses.some((b) => b.id === activeBusinessId)
      ? activeBusinessId
      : businesses[0]?.id || ''
  const [threads, setThreads] = useState<ThreadItem[]>([])
  const [selectedThreadId, setSelectedThreadId] = useState('')
  const [mobileShowThread, setMobileShowThread] = useState(false)
  const [search, setSearch] = useState('')
  const loading = loadingWorkspaces
  const [error, setError] = useState<string | null>(null)

  const loadThreads = useCallback(async (businessId: string, query: string) => {
    if (!businessId) return
    const params = new URLSearchParams({ businessId })
    if (query.trim()) params.set('search', query.trim())
    const res = await fetch(`/api/v1/chat/threads?${params.toString()}`, {
      credentials: 'include',
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در دریافت گفتگوها.')
      setThreads([])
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
    setSelectedThreadId('')
    setMobileShowThread(false)
    setThreads([])
    if (selectedBusinessId) {
      void loadThreads(selectedBusinessId, '')
    }
  }, [selectedBusinessId, loadThreads])

  const totalUnread = threads.reduce((sum, t) => sum + t.unreadCount, 0)

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">{fa.chat.businessInbox}</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.chat.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{fa.chat.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="/dashboard/audit-logs"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            data-testid="inbox-to-audit-logs"
          >
            <History className="h-4 w-4 text-primary" aria-hidden />
            {fa.auditLogs.nav}
          </a>
          <span
            className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary"
            data-testid="inbox-total-unread"
          >
            <Inbox className="h-4 w-4" aria-hidden />
            {toPersianDigits(String(totalUnread))} {fa.chat.unread}
          </span>
          {businesses.length > 0 ? (
            <select
              value={selectedBusinessId}
              onChange={(e) => {
                setActiveBusinessId(e.target.value)
                setSelectedThreadId('')
                setMobileShowThread(false)
              }}
              className="field max-w-xs"
              data-testid="inbox-business-select"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-slate-500">
          ابتدا یک کسب‌وکار بسازید تا صندوق پیام فعال شود.
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
          <div
            className={`surface flex h-[34rem] flex-col overflow-hidden ${
              mobileShowThread ? 'hidden lg:flex' : 'flex'
            }`}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                loadThreads(selectedBusinessId, search)
              }}
              className="flex items-center gap-2 border-b border-slate-100 p-3"
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={fa.chat.searchPlaceholder}
                className="field h-10 flex-1"
                data-testid="inbox-search-input"
              />
              <Button type="submit" variant="outline" size="sm" aria-label="جستجو">
                <Search className="h-4 w-4" aria-hidden />
              </Button>
            </form>

            <div className="flex-1 overflow-y-auto" data-testid="inbox-thread-list">
              {threads.length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">{fa.chat.empty}</p>
              ) : (
                threads.map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      setSelectedThreadId(thread.id)
                      setMobileShowThread(true)
                    }}
                    className={`flex w-full flex-col gap-1 border-b border-slate-100 px-4 py-3 text-start transition hover:bg-slate-50 ${
                      selectedThreadId === thread.id ? 'bg-primary/5' : ''
                    }`}
                    data-testid={`inbox-thread-${thread.id}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {thread.customerName}
                      </span>
                      {thread.unreadCount > 0 ? (
                        <span
                          className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-white"
                          data-testid="inbox-thread-unread"
                        >
                          {toPersianDigits(String(thread.unreadCount))}
                        </span>
                      ) : null}
                    </div>
                    <span className="truncate text-xs text-slate-500" dir="ltr">
                      {thread.customerPhone}
                    </span>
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

          <div className={mobileShowThread ? 'block' : 'hidden lg:block'}>
            {mobileShowThread && (
              <button
                type="button"
                onClick={() => setMobileShowThread(false)}
                className="mb-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <ArrowRight className="h-4 w-4" aria-hidden />
                بازگشت به فهرست گفتگوها
              </button>
            )}
            {selectedThreadId ? (
              <ChatThreadPanel
                threadId={selectedThreadId}
                viewer="staff"
                onActivity={() => loadThreads(selectedBusinessId, search)}
              />
            ) : (
              <div className="surface grid h-[34rem] place-items-center p-8 text-center text-sm text-slate-500">
                {fa.chat.selectThread}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
