// src/app/admin/page.tsx
'use client'

import { Fragment, useCallback, useEffect, useState } from 'react'
import {
  Activity,
  CalendarRange,
  Download,
  Eye,
  EyeOff,
  Percent,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import type { BusinessRecord } from '@/lib/tenants/types'
import { fa } from '@/lib/translations/fa'

type AdminBusiness = BusinessRecord & {
  categoryNameFa: string
  branchCount: number
  staffCount: number
  serviceCount: number
  effectiveFeeBps?: number
  isFeeWaiverActive?: boolean
}

interface AdminPayout {
  id: string
  businessId: string
  businessName: string
  amountToman: number
  shebaNumber: string
  status: string
}

interface PlatformMonthlyReport {
  months: Array<{
    monthKey: string
    monthLabelFa: string
    newUsersCount: number
    newBusinessesCount: number
    newMembershipsCount: number
    totalBookings: number
    confirmedBookings: number
    cancelledOrRejectedBookings: number
    cancellationRatePct: number
    grossRevenueToman: number
    netRevenueToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFee1PctToman: number
  }>
  totals: {
    newUsersCount: number
    newBusinessesCount: number
    newMembershipsCount: number
    totalBookings: number
    confirmedBookings: number
    cancelledOrRejectedBookings: number
    cancellationRatePct: number
    grossRevenueToman: number
    netRevenueToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFee1PctToman: number
    totalRegisteredUsers: number
    totalRegisteredBusinesses: number
  }
}

interface AdminEventItem {
  id: string
  businessId: string
  businessName?: string | null
  actorUserId: string | null
  actorName: string | null
  actorPhone: string | null
  actorRole: string
  action: string
  entityType: string
  entityId: string | null
  summaryFa: string
  metadata: Record<string, unknown> | null
  ipAddress: string | null
  createdAt: string
}

type DurationPreset = '1_YEAR' | '5_YEARS' | 'UNLIMITED' | 'RESET_STANDARD'

const EVENT_ENTITY_OPTIONS = [
  { value: '', label: 'همهٔ بخش‌ها' },
  { value: 'BUSINESS', label: 'تنظیمات و کارمزد کسب‌وکار' },
  { value: 'BOOKING', label: 'رزرو و نوبت‌ها' },
  { value: 'PAYMENT', label: 'پرداخت آنلاین' },
  { value: 'SERVICE', label: 'خدمات' },
  { value: 'AVAILABILITY', label: 'ساعت کار' },
  { value: 'MEDIA', label: 'تصویر هدر' },
  { value: 'STAFF', label: 'پرسنل' },
  { value: 'BRANCH', label: 'شعبه‌ها' },
  { value: 'COUPON', label: 'کد تخفیف' },
  { value: 'MEMBERSHIP_PLAN', label: 'عضویت باشگاه' },
  { value: 'FINANCE', label: 'مالی و تسویه' },
  { value: 'PAYOUT', label: 'درخواست تسویه' },
]

const ADMIN_ROLE_LABELS_FA: Record<string, string> = {
  SUPER_ADMIN: 'ادمین کل پلتفرم',
  OWNER: 'مالک کسب‌وکار',
  ADMIN: 'مدیر کسب‌وکار',
  BRANCH_MANAGER: 'مدیر شعبه',
  OPERATOR: 'اپراتور / پذیرش',
  STAFF: 'متخصص',
  CUSTOMER: 'مشتری / کاربر',
  CHANNEL_BOT: 'ربات / کانال',
  SYSTEM: 'سیستم',
}

const ADMIN_ENTITY_LABELS_FA: Record<string, string> = {
  BUSINESS: 'کسب‌وکار',
  BRANCH: 'شعبه',
  STAFF: 'پرسنل',
  SERVICE: 'خدمت',
  INTAKE_FORM: 'فرم رزرو',
  BOOKING: 'رزرو و نوبت',
  RESCHEDULE_REQUEST: 'جابه‌جایی',
  COUPON: 'کد تخفیف',
  MEMBERSHIP_PLAN: 'عضویت باشگاه',
  PAYOUT: 'تسویه',
  PAYMENT: 'پرداخت آنلاین',
  FINANCE: 'مالی و تسویه',
  CLIENT_NOTE: 'یادداشت',
  CHAT_MESSAGE: 'پیام',
  AVAILABILITY: 'ساعت کار',
  MEDIA: 'تصویر هدر',
}

function formatToman(n: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(n)))} تومان`
}

function formatPercentFromBps(bps: number): string {
  const pct = Number((bps / 100).toFixed(2))
  return `${toPersianDigits(String(pct))}٪`
}

function formatEventDateTimeFa(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  const jalali = toPersianDigits(formatJalali(toJalaliDisplay(d)))
  const time = toPersianDigits(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d),
  )
  return `${jalali} · ${time}`
}

function formatEventMetaLine(ev: AdminEventItem): string | null {
  const meta = ev.metadata || {}
  const parts: string[] = []
  if (ev.action === 'PLATFORM_FEE_POLICY_UPDATED') {
    const prevPct = meta.previousFeePercent
    const nextPct = meta.newFeePercent
    if (typeof prevPct === 'number' && typeof nextPct === 'number') {
      parts.push(
        `تغییر کارمزد: از ${toPersianDigits(String(prevPct))}٪ به ${toPersianDigits(String(nextPct))}٪`,
      )
    }
    const adminName = typeof meta.adminName === 'string' ? meta.adminName : ev.actorName
    if (adminName) parts.push(`ادمین: ${adminName}`)
  }
  if (typeof meta.amountToman === 'number') {
    parts.push(`مبلغ: ${formatToman(meta.amountToman)}`)
  }
  if (typeof meta.refId === 'string' && meta.refId) {
    parts.push(`کد پیگیری: ${meta.refId}`)
  }
  if (typeof meta.sourceChannel === 'string' && meta.sourceChannel) {
    parts.push(`کانال: ${meta.sourceChannel}`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

export default function SuperAdminPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [businesses, setBusinesses] = useState<AdminBusiness[]>([])
  const [payouts, setPayouts] = useState<AdminPayout[]>([])
  const [financeMetrics, setFinanceMetrics] = useState({
    totalGrossToman: 0,
    totalBasePlatformFeeToman: 0,
    totalPlatformFeeDiscountToman: 0,
    totalPlatformFee1PctToman: 0,
    pendingPayoutsCount: 0,
    verifiedTransactionsCount: 0,
  })
  const [stats, setStats] = useState({
    totalBusinesses: 0,
    activeBusinesses: 0,
    publicBusinesses: 0,
    suspendedBusinesses: 0,
    feeDiscountedBusinesses: 0,
    totalBranches: 0,
    totalStaff: 0,
  })
  const [monthlyReport, setMonthlyReport] = useState<PlatformMonthlyReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [feeNotice, setFeeNotice] = useState<string | null>(null)

  // Bulk early-adopter campaign state
  const [bulkLimit, setBulkLimit] = useState('50')
  const [bulkRatePercent, setBulkRatePercent] = useState('0')
  const [bulkDuration, setBulkDuration] = useState<DurationPreset>('5_YEARS')
  const [bulkNote, setBulkNote] = useState('طرح تشویقی ۵۰ کسب‌وکار اول')
  const [bulkSaving, setBulkSaving] = useState(false)

  // Per-business inline fee override editor state
  const [editingFeeBizId, setEditingFeeBizId] = useState<string | null>(null)
  const [editFeePercent, setEditFeePercent] = useState('0')
  const [editFeeDuration, setEditFeeDuration] = useState<DurationPreset>('5_YEARS')
  const [editFeeNote, setEditFeeNote] = useState('')
  const [savingSingleFee, setSavingSingleFee] = useState(false)

  // Central Event Viewer state
  const [events, setEvents] = useState<AdminEventItem[]>([])
  const [eventsTotal, setEventsTotal] = useState(0)
  const [eventsBusinessId, setEventsBusinessId] = useState('')
  const [eventsEntityType, setEventsEntityType] = useState('')
  const [eventsSearch, setEventsSearch] = useState('')
  const [eventsLoading, setEventsLoading] = useState(false)

  const loadEvents = useCallback(
    async (bizOverride?: string, entityOverride?: string, qOverride?: string) => {
      setEventsLoading(true)
      try {
        const sp = new URLSearchParams({ limit: '120' })
        const biz = bizOverride !== undefined ? bizOverride : eventsBusinessId
        const ent = entityOverride !== undefined ? entityOverride : eventsEntityType
        const q = qOverride !== undefined ? qOverride : eventsSearch
        if (biz) sp.set('businessId', biz)
        if (ent) sp.set('entityType', ent)
        if (q.trim()) sp.set('q', q.trim())

        const evRes = await fetch(`/api/v1/admin/events?${sp.toString()}`, {
          credentials: 'include',
        })
        if (evRes.ok) {
          const evData = await evRes.json()
          const list = Array.isArray(evData.events)
            ? evData.events
            : Array.isArray(evData.logs)
              ? evData.logs
              : []
          setEvents(list)
          setEventsTotal(typeof evData.totalCount === 'number' ? evData.totalCount : list.length)
        }
      } finally {
        setEventsLoading(false)
      }
    },
    [eventsBusinessId, eventsEntityType, eventsSearch],
  )

  const loadAdminData = useCallback(async () => {
    try {
      const [res, payRes, repRes] = await Promise.all([
        fetch('/api/v1/admin/businesses', { credentials: 'include' }),
        fetch('/api/v1/admin/payouts', { credentials: 'include' }),
        fetch('/api/v1/admin/reports/monthly?months=6', { credentials: 'include' }),
      ])
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'دسترسی غیرمجاز.')
        return
      }
      setBusinesses(Array.isArray(data.businesses) ? data.businesses : [])
      if (data.stats) setStats(data.stats)
      if (payRes.ok) {
        const payData = await payRes.json()
        setPayouts(Array.isArray(payData.payouts) ? payData.payouts : [])
        if (payData.metrics) setFinanceMetrics(payData.metrics)
      }
      if (repRes.ok) {
        const repData = await repRes.json()
        setMonthlyReport(repData)
      }
      setError(null)
      await loadEvents()
    } catch {
      setError('خطا در دریافت اطلاعات پنل مدیریت کل.')
    } finally {
      setLoading(false)
    }
  }, [loadEvents])

  useEffect(() => {
    fetchCurrentSession().then((user) => {
      setSession(user)
      if (!user) {
        setLoading(false)
        return
      }
      loadAdminData()
    })
  }, [loadAdminData])

  useEffect(() => {
    if (session && !error) {
      loadEvents()
    }
  }, [eventsBusinessId, eventsEntityType, session, error, loadEvents])

  useEffect(() => {
    if (!session || session.platformRole !== 'SUPER_ADMIN' || error) return
    const sp = new URLSearchParams({ scope: 'admin' })
    if (eventsBusinessId) sp.set('businessId', eventsBusinessId)
    if (eventsEntityType) sp.set('entityType', eventsEntityType)

    const source = new EventSource(`/api/v1/events/stream?${sp.toString()}`, {
      withCredentials: true,
    })

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as {
          type?: string
          log?: AdminEventItem
        }
        if (parsed.type === 'event' && parsed.log) {
          const incoming = parsed.log
          const q = eventsSearch.trim().toLowerCase()
          if (q) {
            const hay = [
              incoming.businessName || '',
              incoming.businessId,
              incoming.summaryFa,
              incoming.actorName || '',
              incoming.actorPhone || '',
              incoming.action,
              incoming.entityType,
            ]
              .join(' ')
              .toLowerCase()
            if (!hay.includes(q)) return
          }
          let added = false
          setEvents((prev) => {
            if (prev.some((e) => e.id === incoming.id)) return prev
            added = true
            return [incoming, ...prev].slice(0, 120)
          })
          if (added) {
            setEventsTotal((t) => t + 1)
          }
        }
      } catch {
        // Ignore malformed SSE event payload
      }
    }

    return () => {
      source.close()
    }
  }, [session, error, eventsBusinessId, eventsEntityType, eventsSearch])

  const moderate = async (
    businessId: string,
    patch: { isPublic?: boolean; status?: 'ACTIVE' | 'SUSPENDED' },
  ) => {
    const res = await fetch('/api/v1/admin/businesses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ businessId, ...patch }),
    })
    if (res.ok) {
      loadAdminData()
    }
  }

  const openFeeEditor = (biz: AdminBusiness) => {
    const currentBps = biz.effectiveFeeBps ?? biz.platformFeeRateBps ?? 100
    setEditingFeeBizId(biz.id)
    setEditFeePercent(String(Number((currentBps / 100).toFixed(2))))
    setEditFeeDuration('5_YEARS')
    setEditFeeNote(biz.platformFeeNote || '')
    setFeeNotice(null)
  }

  const saveSingleFeePolicy = async (businessId: string) => {
    setSavingSingleFee(true)
    setFeeNotice(null)
    try {
      const pctNum = Number(editFeePercent)
      const res = await fetch('/api/v1/admin/businesses', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId,
          ...(editFeeDuration !== 'RESET_STANDARD' && Number.isFinite(pctNum)
            ? { platformFeePercent: Math.min(10, Math.max(0, pctNum)) }
            : {}),
          durationPreset: editFeeDuration,
          platformFeeNote: editFeeNote.trim() || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setFeeNotice(data.error || 'خطا در ذخیرهٔ سیاست کارمزد.')
        return
      }
      setEditingFeeBizId(null)
      setFeeNotice('نرخ و مهلت کارمزد پلتفرم برای کسب‌وکار ذخیره شد.')
      await loadAdminData()
    } finally {
      setSavingSingleFee(false)
    }
  }

  const applyBulkCampaign = async (e: React.FormEvent) => {
    e.preventDefault()
    setBulkSaving(true)
    setFeeNotice(null)
    try {
      const limitNum = Math.min(500, Math.max(1, parseInt(bulkLimit, 10) || 50))
      const pctNum = Math.min(10, Math.max(0, Number(bulkRatePercent) || 0))
      const res = await fetch('/api/v1/admin/businesses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          limit: limitNum,
          platformFeePercent: pctNum,
          durationPreset: bulkDuration,
          platformFeeNote: bulkNote.trim() || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setFeeNotice(data.error || 'خطا در اعمال طرح تشویقی.')
        return
      }
      setFeeNotice(
        `طرح تشویقی کارمزد برای ${toPersianDigits(String(data.updatedCount))} کسب‌وکار نخست اعمال شد.`,
      )
      await loadAdminData()
    } finally {
      setBulkSaving(false)
    }
  }

  const reviewPayout = async (payoutId: string, decision: 'PAID' | 'REJECTED') => {
    const res = await fetch('/api/v1/admin/payouts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ payoutId, decision }),
    })
    if (res.ok) {
      loadAdminData()
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="container-page flex h-16 items-center justify-between">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold">time-table.ir</span>
          </a>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <a href="/" className="text-slate-600 hover:text-slate-900">
              بازگشت به سایت
            </a>
            <a href="/dashboard" className="text-primary hover:underline">
              داشبورد
            </a>
          </div>
        </div>
      </header>

      <main className="container-page py-8 space-y-6">
        <div>
          <p className="eyebrow">Super Admin</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.admin.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.admin.subtitle}</p>
        </div>

        {loading ? (
          <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
        ) : !session || error ? (
          <div className="surface p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-amber-600" aria-hidden />
            <h2 className="mt-3 text-base font-bold text-slate-900">
              {error || 'برای دسترسی به کنسول مدیریت کل باید با حساب ادمین وارد شوید.'}
            </h2>
            <p className="mt-2 text-xs text-slate-500">
              شماره‌های مجاز مدیر ارشد از طریق متغیر محیطی SUPER_ADMIN_PHONES (در حالت توسعه
              ۰۹۱۲۰۰۰۰۰۰۰) احراز هویت می‌شوند.
            </p>
            <a
              href="/auth"
              className="mt-5 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
            >
              ورود با شماره همراه
            </a>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div className="surface p-5">
                <p className="text-xs text-slate-500">کل کسب‌وکارها</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {toPersianDigits(String(stats.totalBusinesses))}
                </p>
              </div>
              <div className="surface p-5">
                <p className="text-xs text-slate-500">عمومی و فعال در جستجو</p>
                <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
                  {toPersianDigits(String(stats.publicBusinesses))}
                </p>
              </div>
              <div className="surface p-5">
                <p className="text-xs text-slate-500">دارای تخفیف/معافیت کارمزد</p>
                <p className="mt-2 text-2xl font-bold text-primary tabular-nums">
                  {toPersianDigits(String(stats.feeDiscountedBusinesses ?? 0))}
                </p>
              </div>
              <div className="surface p-5">
                <p className="text-xs text-slate-500">کل شعبه‌ها و متخصصان</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {toPersianDigits(String(stats.totalBranches))} ·{' '}
                  {toPersianDigits(String(stats.totalStaff))}
                </p>
              </div>
            </div>

            {feeNotice && (
              <div
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
                data-testid="admin-fee-feedback"
              >
                {feeNotice}
              </div>
            )}

            {/* Early-Cohort Platform Fee Campaign Panel */}
            <section
              className="surface space-y-4 p-5"
              data-testid="admin-bulk-fee-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Sparkles className="h-4 w-4 text-primary" aria-hidden />
                    {fa.admin.bulkCampaignTitle}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">{fa.admin.bulkCampaignSubtitle}</p>
                </div>
              </div>

              <form
                onSubmit={applyBulkCampaign}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
              >
                <div>
                  <label className="field-label">تعداد کسب‌وکار اول</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={bulkLimit}
                    onChange={(e) => setBulkLimit(e.target.value)}
                    className="field tabular-nums"
                    data-testid="admin-bulk-fee-limit"
                  />
                </div>
                <div>
                  <label className="field-label">نرخ کارمزد (درصد، ۰ = رایگان)</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step="0.1"
                    value={bulkRatePercent}
                    onChange={(e) => setBulkRatePercent(e.target.value)}
                    className="field tabular-nums"
                    data-testid="admin-bulk-fee-rate"
                  />
                </div>
                <div>
                  <label className="field-label">مدت اعتبار طرح</label>
                  <select
                    value={bulkDuration}
                    onChange={(e) => setBulkDuration(e.target.value as DurationPreset)}
                    className="field"
                    data-testid="admin-bulk-fee-duration"
                  >
                    <option value="5_YEARS">۵ سال معافیت/تخفیف</option>
                    <option value="1_YEAR">۱ سال معافیت/تخفیف</option>
                    <option value="UNLIMITED">بدون محدودیت زمانی</option>
                    <option value="RESET_STANDARD">بازگشت به ۱٪ استاندارد</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">توضیح طرح (نمایش در داشبورد)</label>
                  <input
                    type="text"
                    value={bulkNote}
                    onChange={(e) => setBulkNote(e.target.value)}
                    placeholder="مثلاً: معافیت ۵ ساله ۵۰ کسب‌وکار اول"
                    className="field"
                    data-testid="admin-bulk-fee-note"
                  />
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    className="w-full whitespace-nowrap"
                    disabled={bulkSaving}
                    data-testid="admin-bulk-fee-apply-btn"
                  >
                    {bulkSaving ? 'در حال اعمال...' : 'اعمال روی N کسب‌وکار اول'}
                  </Button>
                </div>
              </form>
            </section>

            <p className="px-1 text-[11px] text-slate-500 lg:hidden">
              ← برای مشاهدهٔ همهٔ ستون‌ها و مدیریت کارمزد، جدول را به چپ بکشید.
            </p>
            <div className="table-shell overflow-x-auto">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th className="px-4 py-3 text-right font-medium">نام کسب‌وکار</th>
                    <th className="px-4 py-3 text-right font-medium">دسته‌بندی</th>
                    <th className="px-4 py-3 text-right font-medium">آدرس</th>
                    <th className="px-4 py-3 text-right font-medium">آمار</th>
                    <th className="px-4 py-3 text-right font-medium">نمایش</th>
                    <th className="px-4 py-3 text-right font-medium">وضعیت</th>
                    <th className="px-4 py-3 text-right font-medium">کارمزد پلتفرم</th>
                    <th className="px-4 py-3 text-center font-medium">مدیریت</th>
                  </tr>
                </thead>
                <tbody>
                  {businesses.map((biz) => {
                    const effectiveBps = biz.effectiveFeeBps ?? biz.platformFeeRateBps ?? 100
                    const expLabel = biz.platformFeeExpiresAt
                      ? toPersianDigits(
                          formatJalali(toJalaliDisplay(new Date(biz.platformFeeExpiresAt))),
                        )
                      : 'نامحدود'
                    const isEditing = editingFeeBizId === biz.id

                    return (
                      <Fragment key={biz.id}>
                        <tr className="table-row" data-testid={`admin-business-row-${biz.id}`}>
                          <td className="px-4 py-4 font-semibold text-slate-900">{biz.name}</td>
                          <td className="px-4 py-4 text-xs text-slate-600">{biz.categoryNameFa}</td>
                          <td className="px-4 py-4 font-mono text-xs text-primary" dir="ltr">
                            <a href={`/${biz.slug}`} className="hover:underline">
                              /{biz.slug}
                            </a>
                          </td>
                          <td className="px-4 py-4 text-xs text-slate-600 tabular-nums">
                            {toPersianDigits(String(biz.branchCount))} شعبه ·{' '}
                            {toPersianDigits(String(biz.staffCount))} متخصص
                          </td>
                          <td className="px-4 py-4 text-xs">
                            {biz.isPublic ? (
                              <span className="font-semibold text-emerald-700">عمومی</span>
                            ) : (
                              <span className="font-semibold text-slate-500">خصوصی</span>
                            )}
                          </td>
                          <td className="px-4 py-4 text-xs">
                            <span
                              className={`font-semibold ${
                                biz.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {biz.status === 'ACTIVE' ? 'فعال' : 'معلق'}
                            </span>
                          </td>
                          <td
                            className="px-4 py-4 text-xs"
                            data-testid={`admin-biz-fee-cell-${biz.id}`}
                          >
                            <p
                              className={`font-bold tabular-nums ${
                                effectiveBps === 0
                                  ? 'text-emerald-700'
                                  : effectiveBps < 100
                                    ? 'text-primary'
                                    : 'text-slate-700'
                              }`}
                            >
                              {effectiveBps === 0
                                ? '۰٪ (رایگان)'
                                : `${formatPercentFromBps(effectiveBps)}${
                                    effectiveBps === 100 ? ' استاندارد' : ''
                                  }`}
                            </p>
                            {effectiveBps < 100 && (
                              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                تا {expLabel}
                              </p>
                            )}
                            {biz.platformFeeNote && (
                              <p className="mt-0.5 max-w-[160px] truncate text-[11px] text-slate-500">
                                {biz.platformFeeNote}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-4 text-center">
                            <div className="flex flex-wrap items-center justify-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setEventsBusinessId(biz.id)
                                  document
                                    .getElementById('admin-events-viewer')
                                    ?.scrollIntoView({ behavior: 'smooth' })
                                }}
                                data-testid={`admin-view-events-${biz.id}`}
                              >
                                <Activity className="ml-1 h-3.5 w-3.5" aria-hidden />
                                رویدادها
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  isEditing ? setEditingFeeBizId(null) : openFeeEditor(biz)
                                }
                                data-testid={`admin-edit-fee-${biz.id}`}
                              >
                                <Percent className="ml-1 h-3.5 w-3.5" aria-hidden />
                                تنظیم کارمزد
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => moderate(biz.id, { isPublic: !biz.isPublic })}
                              >
                                {biz.isPublic ? (
                                  <>
                                    <EyeOff className="ml-1 h-3.5 w-3.5" aria-hidden />
                                    مخفی
                                  </>
                                ) : (
                                  <>
                                    <Eye className="ml-1 h-3.5 w-3.5" aria-hidden />
                                    عمومی
                                  </>
                                )}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={biz.status === 'ACTIVE' ? 'destructive' : 'outline'}
                                onClick={() =>
                                  moderate(biz.id, {
                                    status: biz.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                  })
                                }
                              >
                                <ShieldCheck className="ml-1 h-3.5 w-3.5" aria-hidden />
                                {biz.status === 'ACTIVE' ? 'تعلیق' : 'فعالسازی'}
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {isEditing && (
                          <tr
                            className="border-b border-slate-200 bg-slate-50/80"
                            data-testid={`admin-fee-editor-row-${biz.id}`}
                          >
                            <td colSpan={8} className="px-5 py-4">
                              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                                <div>
                                  <label className="field-label">نرخ کارمزد (درصد)</label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={10}
                                    step="0.1"
                                    value={editFeePercent}
                                    onChange={(e) => setEditFeePercent(e.target.value)}
                                    className="field tabular-nums"
                                    data-testid={`admin-fee-rate-input-${biz.id}`}
                                  />
                                </div>
                                <div>
                                  <label className="field-label">مدت اعتبار</label>
                                  <select
                                    value={editFeeDuration}
                                    onChange={(e) =>
                                      setEditFeeDuration(e.target.value as DurationPreset)
                                    }
                                    className="field"
                                    data-testid={`admin-fee-duration-${biz.id}`}
                                  >
                                    <option value="5_YEARS">۵ سال</option>
                                    <option value="1_YEAR">۱ سال</option>
                                    <option value="UNLIMITED">نامحدود</option>
                                    <option value="RESET_STANDARD">بازگشت به ۱٪ استاندارد</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="field-label">توضیح یا علت معافیت</label>
                                  <input
                                    type="text"
                                    value={editFeeNote}
                                    onChange={(e) => setEditFeeNote(e.target.value)}
                                    placeholder="مثلاً: معافیت ۵ ساله ویژه همکاری"
                                    className="field"
                                    data-testid={`admin-fee-note-${biz.id}`}
                                  />
                                </div>
                                <div className="flex items-end gap-2">
                                  <Button
                                    type="button"
                                    disabled={savingSingleFee}
                                    onClick={() => saveSingleFeePolicy(biz.id)}
                                    data-testid={`admin-save-fee-${biz.id}`}
                                  >
                                    {savingSingleFee ? 'در حال ذخیره...' : 'ذخیرهٔ کارمزد'}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setEditingFeeBizId(null)}
                                  >
                                    انصراف
                                  </Button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">حجم کل تراکنش‌های تاییدشده</p>
                  <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums">
                    {formatToman(financeMetrics.totalGrossToman)}
                  </p>
                </div>
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">کارمزد پایه ۱٪ پلتفرم</p>
                  <p
                    className="mt-2 text-lg font-bold text-slate-800 tabular-nums"
                    data-testid="admin-base-commission"
                  >
                    {formatToman(financeMetrics.totalBasePlatformFeeToman)}
                  </p>
                </div>
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">تخفیف و معافیت کارمزد</p>
                  <p
                    className="mt-2 text-lg font-bold text-primary tabular-nums"
                    data-testid="admin-fee-discount"
                  >
                    {formatToman(financeMetrics.totalPlatformFeeDiscountToman)}
                  </p>
                </div>
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">کارمزد خالص کسری پلتفرم</p>
                  <p
                    className="mt-2 text-lg font-bold text-emerald-700 tabular-nums"
                    data-testid="admin-1pct-commission"
                  >
                    {formatToman(financeMetrics.totalPlatformFee1PctToman)}
                  </p>
                </div>
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">درخواست‌های تسویه در انتظار</p>
                  <p className="mt-2 text-lg font-bold text-amber-700 tabular-nums">
                    {toPersianDigits(String(financeMetrics.pendingPayoutsCount))}
                  </p>
                </div>
              </div>

              <div className="table-shell overflow-x-auto">
                <div className="border-b border-slate-100 px-5 py-4">
                  <h2 className="text-sm font-bold text-slate-900">صف تایید تسویه‌های شبا</h2>
                </div>
                <p className="border-b border-slate-100 bg-slate-50/70 px-5 py-1.5 text-[11px] text-slate-500 lg:hidden">
                  ← برای مشاهدهٔ همهٔ ستون‌ها و دکمه‌های تایید، جدول را به چپ بکشید.
                </p>
                <table className="w-full">
                  <thead className="table-head">
                    <tr>
                      <th className="px-5 py-3 text-right font-medium">کسب‌وکار</th>
                      <th className="px-5 py-3 text-right font-medium">مبلغ</th>
                      <th className="px-5 py-3 text-right font-medium">شماره شبا</th>
                      <th className="px-5 py-3 text-right font-medium">وضعیت</th>
                      <th className="px-5 py-3 text-center font-medium">اقدام</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payouts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-500">
                          درخواست تسویه‌ای ثبت نشده است.
                        </td>
                      </tr>
                    ) : (
                      payouts.map((p) => (
                        <tr key={p.id} className="table-row">
                          <td className="px-5 py-3.5 text-xs font-semibold text-slate-900">
                            {p.businessName}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-bold tabular-nums">
                            {formatToman(p.amountToman)}
                          </td>
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-600" dir="ltr">
                            {p.shebaNumber}
                          </td>
                          <td className="px-5 py-3.5 text-xs font-semibold">
                            <span
                              className={
                                p.status === 'PAID'
                                  ? 'text-emerald-700'
                                  : p.status === 'REJECTED'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                              }
                            >
                              {p.status === 'PAID'
                                ? 'واریز شده'
                                : p.status === 'REJECTED'
                                  ? 'رد و بازگشت'
                                  : 'در انتظار'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-center">
                            {p.status === 'PENDING' && (
                              <div className="flex items-center justify-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => reviewPayout(p.id, 'PAID')}
                                  data-testid={`approve-payout-${p.id}`}
                                >
                                  تایید و واریز شبا
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => reviewPayout(p.id, 'REJECTED')}
                                  data-testid={`reject-payout-${p.id}`}
                                >
                                  رد و بازگشت
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {monthlyReport && (
                <div className="space-y-4 pt-2" data-testid="admin-monthly-report-section">
                  <div className="table-shell overflow-x-auto">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                      <div>
                        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                          <CalendarRange className="h-4 w-4 text-primary" aria-hidden />
                          {fa.monthlyReports.platformTitle}
                        </h2>
                        <p className="mt-1 text-xs text-slate-500">
                          {fa.monthlyReports.platformSubtitle}
                        </p>
                      </div>
                      <a
                        href="/api/v1/admin/reports/monthly?months=6&format=csv"
                        className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        data-testid="admin-export-monthly-csv"
                      >
                        <Download className="h-3.5 w-3.5 text-primary" aria-hidden />
                        {fa.monthlyReports.exportCsv}
                      </a>
                    </div>

                    <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/50 p-4 sm:grid-cols-3 lg:grid-cols-6">
                      <div>
                        <p className="text-[11px] text-slate-500">کل کاربران ثبت‌نام‌شده</p>
                        <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                          {toPersianDigits(String(monthlyReport.totals.totalRegisteredUsers))}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">کسب‌وکارهای ثبت‌شده</p>
                        <p className="mt-1 text-lg font-bold text-primary tabular-nums">
                          {toPersianDigits(String(monthlyReport.totals.totalRegisteredBusinesses))}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">نرخ لغو کل دوره</p>
                        <p className="mt-1 text-lg font-bold text-red-700 tabular-nums">
                          {toPersianDigits(String(monthlyReport.totals.cancellationRatePct))}٪
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">کارمزد پایه ۱٪</p>
                        <p className="mt-1 text-base font-bold text-slate-800 tabular-nums">
                          {formatToman(monthlyReport.totals.basePlatformFeeToman)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">تخفیف کارمزد</p>
                        <p className="mt-1 text-base font-bold text-primary tabular-nums">
                          {formatToman(monthlyReport.totals.platformFeeDiscountToman)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">کارمزد خالص کسری</p>
                        <p className="mt-1 text-base font-bold text-emerald-700 tabular-nums">
                          {formatToman(monthlyReport.totals.platformFee1PctToman)}
                        </p>
                      </div>
                    </div>

                    <table className="w-full">
                      <thead className="table-head">
                        <tr>
                          <th className="px-4 py-3 text-right font-medium">ماه شمسی</th>
                          <th className="px-4 py-3 text-right font-medium">ثبت‌نام کاربر</th>
                          <th className="px-4 py-3 text-right font-medium">ثبت‌نام کسب‌وکار</th>
                          <th className="px-4 py-3 text-right font-medium">عضویت جدید</th>
                          <th className="px-4 py-3 text-right font-medium">کل / تاییدشده</th>
                          <th className="px-4 py-3 text-right font-medium">لغو و رد (نرخ)</th>
                          <th className="px-4 py-3 text-right font-medium">درآمد خالص</th>
                          <th className="px-4 py-3 text-right font-medium">کارمزد پایه ۱٪</th>
                          <th className="px-4 py-3 text-right font-medium">تخفیف کارمزد</th>
                          <th className="px-4 py-3 text-right font-medium">کارمزد خالص کسری</th>
                        </tr>
                      </thead>
                      <tbody data-testid="admin-monthly-report-table-body">
                        {monthlyReport.months
                          .slice()
                          .reverse()
                          .map((m) => (
                            <tr key={m.monthKey} className="table-row">
                              <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold text-slate-900">
                                {m.monthLabelFa}
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-primary tabular-nums">
                                {toPersianDigits(String(m.newUsersCount))}
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-slate-800 tabular-nums">
                                {toPersianDigits(String(m.newBusinessesCount))}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                                {toPersianDigits(String(m.newMembershipsCount))}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                                {toPersianDigits(String(m.totalBookings))} ·{' '}
                                <span className="text-emerald-700">
                                  {toPersianDigits(String(m.confirmedBookings))}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs text-red-700 tabular-nums">
                                {toPersianDigits(String(m.cancelledOrRejectedBookings))} (
                                {toPersianDigits(String(m.cancellationRatePct))}٪)
                              </td>
                              <td className="px-4 py-3 text-xs font-bold text-emerald-700 tabular-nums">
                                {formatToman(m.netRevenueToman)}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-700 tabular-nums">
                                {formatToman(m.basePlatformFeeToman)}
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-primary tabular-nums">
                                {formatToman(m.platformFeeDiscountToman)}
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-amber-700 tabular-nums">
                                {formatToman(m.platformFee1PctToman)}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Central Event Viewer Section */}
              <section
                id="admin-events-viewer"
                className="table-shell overflow-x-auto"
                data-testid="admin-events-viewer"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Activity className="h-4 w-4 text-primary" aria-hidden />
                      مرکز مشاهدهٔ رویدادهای سامانه
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      نمایش زندهٔ تمام رویدادهای رزرو، پرداخت آنلاین، خدمات، ساعت کار، تصویر هدر و تغییر کارمزد به‌تفکیک کسب‌وکار.
                    </p>
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums" data-testid="admin-events-total">
                    مجموع {toPersianDigits(String(eventsTotal))} رویداد
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 border-b border-slate-100 bg-slate-50/40 p-4 md:grid-cols-4">
                  <select
                    value={eventsBusinessId}
                    onChange={(e) => setEventsBusinessId(e.target.value)}
                    className="field h-10"
                    data-testid="admin-events-business-select"
                  >
                    <option value="">همهٔ کسب‌وکارها</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={eventsEntityType}
                    onChange={(e) => setEventsEntityType(e.target.value)}
                    className="field h-10"
                    data-testid="admin-events-entity-select"
                  >
                    {EVENT_ENTITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      loadEvents(eventsBusinessId, eventsEntityType, eventsSearch)
                    }}
                    className="flex items-center gap-2 md:col-span-2"
                  >
                    <input
                      value={eventsSearch}
                      onChange={(e) => setEventsSearch(e.target.value)}
                      placeholder="جستجو در شرح رویداد، نام یا کد..."
                      className="field h-10 flex-1"
                      data-testid="admin-events-search-input"
                    />
                    <Button type="submit" variant="outline" size="sm" aria-label="جستجوی رویداد">
                      <Search className="h-4 w-4" aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => loadEvents()}
                      disabled={eventsLoading}
                      data-testid="admin-events-refresh-btn"
                      aria-label="بروزرسانی رویدادها"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${eventsLoading ? 'animate-spin' : ''}`}
                        aria-hidden
                      />
                    </Button>
                  </form>
                </div>

                <table className="w-full">
                  <thead className="table-head">
                    <tr>
                      <th className="px-4 py-3 text-right font-medium">زمان (شمسی)</th>
                      <th className="px-4 py-3 text-right font-medium">کسب‌وکار</th>
                      <th className="px-4 py-3 text-right font-medium">انجام‌دهنده</th>
                      <th className="px-4 py-3 text-right font-medium">بخش</th>
                      <th className="px-4 py-3 text-right font-medium">شرح رویداد</th>
                      <th className="px-4 py-3 text-right font-medium">کد رویداد</th>
                    </tr>
                  </thead>
                  <tbody data-testid="admin-events-table-body">
                    {events.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                          رویدادی با فیلترهای انتخاب‌شده یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      events.map((ev) => {
                        const extraMeta = formatEventMetaLine(ev)
                        return (
                          <tr
                            key={ev.id}
                            className="table-row"
                            data-testid={`admin-event-row-${ev.action}`}
                          >
                            <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                              {formatEventDateTimeFa(ev.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-900">
                                {ev.businessName || '—'}
                              </p>
                              <p className="mt-0.5 font-mono text-[10px] text-slate-500" dir="ltr">
                                {ev.businessId}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <p className="font-semibold text-slate-900">
                                {ev.actorName || ev.actorPhone || 'سیستم'}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {ADMIN_ROLE_LABELS_FA[ev.actorRole] || ev.actorRole}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-700">
                              {ADMIN_ENTITY_LABELS_FA[ev.entityType] || ev.entityType}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-800">
                              <p className="font-medium">{ev.summaryFa}</p>
                              {extraMeta && (
                                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                                  {extraMeta}
                                </p>
                              )}
                            </td>
                            <td
                              className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500"
                              dir="ltr"
                            >
                              {ev.action}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
