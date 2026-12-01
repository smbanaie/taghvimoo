// src/app/dashboard/notes/page.tsx
// Phase P3-1 — Private notebook: every visible note for the selected business.
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FileText, Lock, Users } from 'lucide-react'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessItem {
  id: string
  name: string
}

interface ClientOption {
  key: string
  name: string
}

interface NoteRecord {
  id: string
  authorName: string
  customerKey: string
  customerName: string
  visibility: 'AUTHOR_ONLY' | 'BUSINESS_STAFF'
  title: string
  content: string
  colorTag: string | null
  createdAt: string
}

const TAG_CLASS: Record<string, string> = {
  slate: 'bg-slate-300',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  sky: 'bg-sky-500',
  violet: 'bg-violet-500',
}

function formatDate(value: string): string {
  try {
    return formatJalali(toJalaliDisplay(new Date(value)))
  } catch {
    return '—'
  }
}

export default function NotesDashboardPage() {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [clients, setClients] = useState<ClientOption[]>([])
  const [clientKey, setClientKey] = useState('')
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadNotes = useCallback(async (businessId: string, filterKey: string) => {
    if (!businessId) return
    const params = new URLSearchParams({ businessId })
    if (filterKey) params.set('clientKey', filterKey)
    const res = await fetch(`/api/v1/notes?${params.toString()}`, { credentials: 'include' })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در دریافت یادداشت‌ها.')
      setNotes([])
      return
    }
    setError(null)
    setNotes(Array.isArray(data.notes) ? data.notes : [])
  }, [])

  const loadClients = useCallback(async (businessId: string) => {
    const res = await fetch(
      `/api/v1/clients?businessId=${encodeURIComponent(businessId)}`,
      { credentials: 'include' },
    )
    const data = await res.json()
    if (res.ok) {
      setClients(Array.isArray(data.clients) ? data.clients : [])
    }
  }, [])

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        const list: BusinessItem[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBusinessId(list[0].id)
          loadClients(list[0].id)
          return loadNotes(list[0].id, '')
        }
        return undefined
      })
      .finally(() => setLoading(false))
  }, [loadClients, loadNotes])

  const groupedLinks = useMemo(
    () =>
      new Map(
        clients.map((c) => [
          c.key,
          `/dashboard/clients/${encodeURIComponent(c.key)}?businessId=${encodeURIComponent(
            selectedBusinessId,
          )}`,
        ]),
      ),
    [clients, selectedBusinessId],
  )

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">دفتر یادداشت متخصصان</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.notes.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{fa.notes.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businesses.length > 0 && (
            <select
              value={selectedBusinessId}
              onChange={(e) => {
                setSelectedBusinessId(e.target.value)
                setClientKey('')
                loadClients(e.target.value)
                loadNotes(e.target.value, '')
              }}
              className="field max-w-xs"
              data-testid="notes-business-select"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={clientKey}
            onChange={(e) => {
              setClientKey(e.target.value)
              loadNotes(selectedBusinessId, e.target.value)
            }}
            className="field max-w-xs"
            aria-label={fa.notes.filterClient}
            data-testid="notes-client-filter"
          >
            <option value="">{fa.notes.allClients}</option>
            {clients.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <p className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-900">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {fa.notes.privateNotice}
      </p>

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-slate-600">
          ابتدا یک کسب‌وکار راه‌اندازی کنید.
        </div>
      ) : notes.length === 0 ? (
        <div className="surface p-10 text-center">
          <FileText className="mx-auto h-9 w-9 text-slate-400" aria-hidden />
          <p className="mt-3 text-sm text-slate-500">{fa.notes.empty}</p>
          <p className="mt-1 text-xs text-slate-400">
            برای نوشتن یادداشت، پروندهٔ مشتری را باز کنید.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => (
            <article key={note.id} className="surface p-5" data-testid="note-list-item">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      TAG_CLASS[note.colorTag ?? 'slate'] ?? TAG_CLASS.slate
                    }`}
                    aria-hidden
                  />
                  <h2 className="truncate text-sm font-bold text-slate-900">{note.title}</h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    note.visibility === 'AUTHOR_ONLY'
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-sky-50 text-sky-700'
                  }`}
                >
                  {note.visibility === 'AUTHOR_ONLY' ? (
                    <Lock className="h-3 w-3" aria-hidden />
                  ) : (
                    <Users className="h-3 w-3" aria-hidden />
                  )}
                  {note.visibility === 'AUTHOR_ONLY'
                    ? fa.notes.authorOnlyBadge
                    : fa.notes.businessStaffBadge}
                </span>
              </div>

              <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                {note.content}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                <span>
                  {note.customerName} · {fa.notes.writtenBy}: {note.authorName} ·{' '}
                  {formatDate(note.createdAt)}
                </span>
                {groupedLinks.has(note.customerKey) && (
                  <Link
                    href={groupedLinks.get(note.customerKey) as string}
                    className="font-semibold text-primary hover:underline"
                  >
                    {fa.clients.openDossier}
                  </Link>
                )}
              </div>
            </article>
          ))}
          <p className="text-center text-[11px] text-slate-400">
            {toPersianDigits(String(notes.length))} یادداشت
          </p>
        </div>
      )}
    </div>
  )
}
