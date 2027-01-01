// src/app/dashboard/clients/page.tsx
// Phase P3-1 — Client dossier index with aggregated stats and note counts.
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Download, MessageSquareText, Search, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fa } from '@/lib/translations/fa'

interface ClientItem {
  key: string
  customerId: string | null
  name: string
  phone: string
  bookingsCount: number
  lastBookingAt: string | null
  totalPaidToman: number
  notesCount: number
  tags: string[]
}

const TAG_CLASS: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700',
  emerald: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-800',
  rose: 'bg-rose-100 text-rose-700',
  sky: 'bg-sky-100 text-sky-700',
  violet: 'bg-violet-100 text-violet-700',
}

function formatToman(value: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(value))} تومان`
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  try {
    return formatJalali(toJalaliDisplay(new Date(iso)))
  } catch {
    return '—'
  }
}

export default function ClientsDashboardPage() {
  const { businesses, activeBusinessId, setActiveBusinessId, loadingWorkspaces } = useWorkspace()
  const selectedBusinessId =
    activeBusinessId && businesses.some((b) => b.id === activeBusinessId)
      ? activeBusinessId
      : businesses[0]?.id || ''
  const [clients, setClients] = useState<ClientItem[]>([])
  const [search, setSearch] = useState('')
  const loading = loadingWorkspaces
  const [error, setError] = useState<string | null>(null)

  const loadClients = useCallback(async (businessId: string, query: string) => {
    if (!businessId) return
    const params = new URLSearchParams({ businessId })
    if (query.trim()) params.set('search', query.trim())
    const res = await fetch(`/api/v1/clients?${params.toString()}`, {
      credentials: 'include',
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در دریافت فهرست مشتریان.')
      setClients([])
      return
    }
    setError(null)
    setClients(Array.isArray(data.clients) ? data.clients : [])
  }, [])

  useEffect(() => {
    setClients([])
    setSearch('')
    if (selectedBusinessId) {
      void loadClients(selectedBusinessId, '')
    }
  }, [selectedBusinessId, loadClients])

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault()
    loadClients(selectedBusinessId, search)
  }

  const handleExportCsv = () => {
    const csvCell = (val: unknown) => {
      const s = String(val ?? '')
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }
    const header = ['نام مشتری', 'شماره همراه', 'تعداد نوبت', 'جمع پرداخت (تومان)', 'تعداد یادداشت', 'آخرین مراجعه']
    const rows = clients.map((c) =>
      [c.name, c.phone, c.bookingsCount, c.totalPaidToman, c.notesCount, formatDate(c.lastBookingAt)]
        .map(csvCell)
        .join(','),
    )
    const blob = new Blob(['\ufeff' + [header.map(csvCell).join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'clients.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">پروندهٔ مشتریان و یادداشت‌های خصوصی</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.clients.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{fa.clients.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {clients.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              data-testid="export-clients-csv"
            >
              <Download className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              خروجی CSV
            </Button>
          )}
          {businesses.length > 0 && (
            <select
              value={selectedBusinessId}
              onChange={(e) => {
                setActiveBusinessId(e.target.value)
              }}
              className="field max-w-xs"
              data-testid="clients-business-select"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-slate-600">
          ابتدا یک کسب‌وکار راه‌اندازی کنید.
        </div>
      ) : (
        <>
          <form onSubmit={handleSearch} className="surface flex flex-wrap items-center gap-3 p-4">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={fa.clients.searchPlaceholder}
                className="field pe-9"
                data-testid="clients-search-input"
              />
            </div>
            <Button type="submit" variant="outline" data-testid="clients-search-btn">
              جستجو
            </Button>
          </form>

          {clients.length === 0 ? (
            <div className="surface p-10 text-center">
              <UserRound className="mx-auto h-9 w-9 text-slate-400" aria-hidden />
              <p className="mt-3 text-sm text-slate-500">{fa.clients.empty}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {clients.map((client) => (
                <div
                  key={client.key}
                  className="surface flex flex-col gap-4 p-5"
                  data-testid="client-card"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-slate-900">{client.name}</p>
                      <p className="mt-1 font-mono text-xs text-slate-500" dir="ltr">
                        {toPersianDigits(client.phone)}
                      </p>
                    </div>
                    <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                      <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
                      {toPersianDigits(String(client.notesCount))}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-50 px-2 py-2">
                      <p className="text-[11px] text-slate-500">{fa.clients.bookingsCount}</p>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-800">
                        {toPersianDigits(String(client.bookingsCount))}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-2 py-2">
                      <p className="text-[11px] text-slate-500">{fa.clients.totalPaid}</p>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-emerald-700">
                        {formatToman(client.totalPaidToman)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 px-2 py-2">
                      <p className="text-[11px] text-slate-500">{fa.clients.lastVisit}</p>
                      <p className="mt-0.5 text-[11px] font-bold text-slate-800">
                        {formatDate(client.lastBookingAt)}
                      </p>
                    </div>
                  </div>

                  {client.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {client.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            TAG_CLASS[tag] ?? TAG_CLASS.slate
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <Link
                    href={`/dashboard/clients/${encodeURIComponent(client.key)}?businessId=${encodeURIComponent(selectedBusinessId)}`}
                    className="mt-auto inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-primary hover:text-primary"
                    data-testid="client-open-btn"
                  >
                    {fa.clients.openDossier}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
