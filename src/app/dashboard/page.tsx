// src/app/dashboard/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Building2 } from 'lucide-react'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import { toPersianDigits } from '@/lib/jalali/adapter'
import type { SessionUser } from '@/lib/auth/session'
import { ActivityLogs } from '@/components/dashboard/activity-logs'
import { useWorkspace } from '@/components/dashboard/workspace-context'

type BookingRow = {
  id: string
  eventTitle: string
  attendeeName: string
  jalaliDate: string
  timeLabel: string
  status: string
}

type Stats = {
  upcoming: number
  cancelled: number
  activeEventTypes: number
}

type PortfolioSummary = {
  businessId: string
  name: string
  slug: string
  myRole: string
  roleLabelFa: string
  myBranchName: string | null
  upcomingCount: number
  pendingApprovalCount: number
  cancelledCount: number
  totalCount: number
}

const STAT_CARDS = [
  {
    key: 'upcoming' as const,
    label: 'نوبت‌های آینده',
    tone: 'bg-primary/10 text-primary',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="h-5 w-5" aria-hidden>
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M8 3v4M16 3v4M3 10h18" />
      </svg>
    ),
  },
  {
    key: 'cancelled' as const,
    label: 'نوبت‌های لغو شده',
    tone: 'bg-red-50 text-red-600',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" className="h-5 w-5" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="m9 9 6 6M15 9l-6 6" />
      </svg>
    ),
  },
  {
    key: 'activeEventTypes' as const,
    label: 'انواع رویداد فعال',
    tone: 'bg-emerald-50 text-emerald-600',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
        <path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" />
        <path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5" />
      </svg>
    ),
  },
]

export default function DashboardPage() {
  const {
    activeBusiness,
    activeBusinessId,
    allBusinessesMode,
    businesses,
    setActiveBusinessId,
    hasCapability,
    loadingWorkspaces,
    handleAccessRevoked,
  } = useWorkspace()
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<BookingRow[]>([])
  const [portfolio, setPortfolio] = useState<PortfolioSummary[]>([])
  const [stats, setStats] = useState<Stats>({
    upcoming: 0,
    cancelled: 0,
    activeEventTypes: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchCurrentSession().then((user) => {
      if (active) setSession(user)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (loadingWorkspaces) return
    let active = true
    setLoading(true)
    setError(null)

    const bookingsUrl =
      !allBusinessesMode && activeBusinessId
        ? `/api/bookings?businessId=${encodeURIComponent(activeBusinessId)}`
        : '/api/bookings'

    const requests: Promise<unknown>[] = [
      fetch(bookingsUrl, { credentials: 'include' }).then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'خطا در دریافت نوبت‌ها.')
        return data
      }),
    ]

    if (businesses.length > 1) {
      requests.push(
        fetch('/api/v1/businesses/summary', { credentials: 'include' })
          .then((res) => (res.ok ? res.json() : { summaries: [] }))
          .catch(() => ({ summaries: [] })),
      )
    }

    Promise.all(requests)
      .then(([data, summaryData]) => {
        if (!active) return
        const bookingPayload = data as { bookings?: BookingRow[]; stats?: Stats }
        setBookings(Array.isArray(bookingPayload.bookings) ? bookingPayload.bookings : [])
        if (bookingPayload.stats) setStats(bookingPayload.stats)
        if (summaryData && typeof summaryData === 'object') {
          const s = summaryData as { summaries?: PortfolioSummary[] }
          setPortfolio(Array.isArray(s.summaries) ? s.summaries : [])
        }
      })
      .catch((err: Error) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [activeBusinessId, allBusinessesMode, businesses.length, loadingWorkspaces])

  if (loading || !session) return null

  const recent = bookings.slice(-5).reverse()
  const previewSlug = activeBusiness?.slug || 'demo'

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">
            {allBusinessesMode
              ? 'نمای یکپارچهٔ کسب‌وکارها'
              : activeBusiness?.myBranchName
                ? `${activeBusiness.name} · ${activeBusiness.myBranchName}`
                : activeBusiness?.name || 'داشبورد'}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {allBusinessesMode ? 'همهٔ کسب‌وکارهای من' : 'داشبورد'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            خوش آمدید، {session.name || <bdi>{session.phoneNumber}</bdi>}
            {activeBusiness && !allBusinessesMode ? ` · نقش شما: ${activeBusiness.roleLabelFa}` : ''}
          </p>
        </div>
        <a href={`/book/${previewSlug}`} className="btn-secondary h-10 px-4">
          مشاهدهٔ صفحهٔ رزرو
        </a>
      </div>

      {error && (
        <div
          data-testid="dashboard-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {allBusinessesMode && portfolio.length > 0 && (
        <section
          data-testid="multi-business-rollup"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {portfolio.map((item) => (
            <button
              key={item.businessId}
              type="button"
              onClick={() => setActiveBusinessId(item.businessId)}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 text-start transition hover:border-primary/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-bold text-slate-900">{item.name}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {item.roleLabelFa}
                    {item.myBranchName ? ` · ${item.myBranchName}` : ''}
                  </p>
                </div>
                <Building2 className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs tabular-nums">
                <div>
                  <span className="block text-[11px] text-slate-500">آینده</span>
                  <span className="font-bold text-slate-900">
                    {toPersianDigits(String(item.upcomingCount))}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">در انتظار</span>
                  <span className="font-bold text-amber-700">
                    {toPersianDigits(String(item.pendingApprovalCount))}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-500">کل نوبت</span>
                  <span className="font-bold text-slate-900">
                    {toPersianDigits(String(item.totalCount))}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {STAT_CARDS.map((card) => (
          <div key={card.key} className="surface p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500">{card.label}</p>
              <span className={`grid h-9 w-9 place-items-center rounded-xl ${card.tone}`}>
                {card.icon}
              </span>
            </div>
            <p
              className="mt-4 text-3xl font-bold tabular-nums text-slate-900"
              data-testid={
                card.key === 'upcoming'
                  ? 'stat-upcoming'
                  : card.key === 'cancelled'
                    ? 'stat-cancelled'
                    : 'stat-event-types'
              }
            >
              {toPersianDigits(String(stats[card.key]))}
            </p>
          </div>
        ))}
      </div>

      <div className="table-shell">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">نوبت‌های اخیر</h2>
          <a href="/dashboard/bookings" className="text-xs font-medium text-primary hover:underline">
            مشاهدهٔ همه
          </a>
        </div>
        <p className="border-b border-slate-100 bg-slate-50/70 px-5 py-1.5 text-[11px] text-slate-500 lg:hidden">
          ← برای مشاهدهٔ همهٔ ستون‌ها، جدول را به چپ بکشید.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-3 text-right font-medium">رویداد</th>
                <th className="px-5 py-3 text-right font-medium">مشتری</th>
                <th className="px-5 py-3 text-right font-medium">تاریخ</th>
                <th className="px-5 py-3 text-right font-medium">زمان</th>
                <th className="px-5 py-3 text-right font-medium">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">
                    هیچ نوبتی یافت نشد.
                  </td>
                </tr>
              ) : (
                recent.map((b) => (
                  <tr key={b.id} className="table-row">
                    <td className="px-5 py-4 font-medium text-slate-900">{b.eventTitle}</td>
                    <td className="px-5 py-4 text-slate-700">{b.attendeeName}</td>
                    <td className="px-5 py-4 tabular-nums text-slate-600">{toPersianDigits(b.jalaliDate)}</td>
                    <td className="px-5 py-4 tabular-nums text-slate-600">{toPersianDigits(b.timeLabel)}</td>
                    <td className="px-5 py-4">
                      <span
                        className={`status-pill ${
                          b.status === 'confirmed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : b.status === 'cancelled'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {b.status === 'confirmed'
                          ? 'تأیید شده'
                          : b.status === 'cancelled'
                            ? 'لغو شده'
                            : b.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {hasCapability('activity.view_ops') && (
        <ActivityLogs
          compact={true}
          showHeader={false}
          showInboxLink={false}
          showDateRangeFilter={false}
          enableRealtime={true}
          businessId={allBusinessesMode ? undefined : activeBusinessId || undefined}
          onBusinessChange={setActiveBusinessId}
          onAccessRevoked={handleAccessRevoked}
        />
      )}
    </div>
  )
}
