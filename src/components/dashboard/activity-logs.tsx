// src/components/dashboard/activity-logs.tsx
// Reusable 'Activity Logs' component powered by CentralEventDispatcher:
// 1. Fetches historical BusinessAuditLog entries via GET /api/v1/audit-logs?businessId=...
// 2. Opens a live EventSource stream via GET /api/v1/events/stream?businessId=...
//    to capture new reservations, payments, service updates, availability changes,
//    header edits, and platform fee policy updates in real time.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Inbox, Pause, Play, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

export interface ActivityLogBusiness {
  id: string
  name: string
}

export interface ActivityLogItem {
  id: string
  businessId: string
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

export interface ActivityLogsProps {
  businessId?: string
  initialBusinessId?: string
  compact?: boolean
  title?: string
  subtitle?: string
  showHeader?: boolean
  showInboxLink?: boolean
  showDateRangeFilter?: boolean
  enableRealtime?: boolean
  onBusinessChange?: (businessId: string) => void
  onAccessRevoked?: (reason?: string) => void
}

const ENTITY_OPTIONS = [
  { value: '', label: 'همهٔ بخش‌ها' },
  { value: 'BOOKING', label: 'نوبت‌ها و رزروها' },
  { value: 'PAYMENT', label: 'پرداخت‌های آنلاین' },
  { value: 'SERVICE', label: 'خدمات و رویدادها' },
  { value: 'AVAILABILITY', label: 'ساعت کار' },
  { value: 'BUSINESS', label: 'تنظیمات و کارمزد کسب‌وکار' },
  { value: 'MEDIA', label: 'تصویر هدر صفحه' },
  { value: 'STAFF', label: 'پرسنل و متخصصان' },
  { value: 'BRANCH', label: 'شعبه‌ها' },
  { value: 'INTAKE_FORM', label: 'فرم اطلاعات پیش از رزرو' },
  { value: 'RESCHEDULE_REQUEST', label: 'درخواست تغییر زمان' },
  { value: 'COUPON', label: 'کدهای تخفیف' },
  { value: 'MEMBERSHIP_PLAN', label: 'پلن‌های عضویت باشگاه' },
  { value: 'PAYOUT', label: 'درخواست تسویه شبا' },
  { value: 'FINANCE', label: 'مالی و تایید تسویه' },
  { value: 'CLIENT_NOTE', label: 'یادداشت‌های خصوصی' },
  { value: 'CHAT_MESSAGE', label: 'صندوق پیام' },
]

const QUICK_ENTITY_FILTERS = [
  { value: '', label: 'همه' },
  { value: 'BOOKING', label: 'نوبت‌ها' },
  { value: 'PAYMENT', label: 'پرداخت‌ها' },
  { value: 'SERVICE', label: 'خدمات' },
  { value: 'AVAILABILITY', label: 'ساعت کار' },
  { value: 'BUSINESS', label: 'کسب‌وکار و کارمزد' },
  { value: 'MEDIA', label: 'هدر' },
]

const ROLE_LABELS_FA: Record<string, string> = {
  SUPER_ADMIN: 'ادمین کل پلتفرم',
  OWNER: 'مالک',
  ADMIN: 'مدیر',
  BRANCH_MANAGER: 'مدیر شعبه',
  OPERATOR: 'اپراتور / پذیرش',
  STAFF: 'متخصص',
  CUSTOMER: 'مشتری / کاربر',
  CHANNEL_BOT: 'ربات / کانال',
  SYSTEM: 'سیستم',
}

const ENTITY_LABELS_FA: Record<string, string> = {
  BUSINESS: 'کسب‌وکار',
  BRANCH: 'شعبه',
  STAFF: 'پرسنل',
  SERVICE: 'خدمت',
  INTAKE_FORM: 'فرم رزرو',
  BOOKING: 'نوبت',
  PAYMENT: 'پرداخت آنلاین',
  RESCHEDULE_REQUEST: 'جابه‌جایی',
  COUPON: 'کد تخفیف',
  MEMBERSHIP_PLAN: 'عضویت باشگاه',
  PAYOUT: 'تسویه',
  FINANCE: 'مالی و تسویه',
  CLIENT_NOTE: 'یادداشت',
  CHAT_MESSAGE: 'پیام',
  AVAILABILITY: 'ساعت کار',
  MEDIA: 'تصویر هدر',
}

function formatDateTimeFa(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  const jalali = toPersianDigits(formatJalali(toJalaliDisplay(d)))
  const time = toPersianDigits(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d),
  )
  return `${jalali} · ${time}`
}

function formatAuditMetadataLine(log: ActivityLogItem): string | null {
  const meta = log.metadata || {}
  const parts: string[] = []

  if (log.action === 'PLATFORM_FEE_POLICY_UPDATED') {
    const bizId = typeof meta.businessId === 'string' ? meta.businessId : log.businessId
    parts.push(`شناسه کسب‌وکار: ${bizId}`)
    const prevPct = meta.previousFeePercent
    const nextPct = meta.newFeePercent
    if (typeof prevPct === 'number' && typeof nextPct === 'number') {
      parts.push(
        `تغییر کارمزد: از ${toPersianDigits(String(prevPct))}٪ به ${toPersianDigits(String(nextPct))}٪`,
      )
    }
    const adminName = typeof meta.adminName === 'string' ? meta.adminName : log.actorName
    const adminPhone = typeof meta.adminPhone === 'string' ? meta.adminPhone : log.actorPhone
    if (adminName) {
      parts.push(
        `ادمین مجری: ${adminName}${adminPhone ? ` (${toPersianDigits(adminPhone)})` : ''}`,
      )
    }
    if (typeof meta.platformFeeNote === 'string' && meta.platformFeeNote) {
      parts.push(`شرح: ${meta.platformFeeNote}`)
    }
  } else {
    if (typeof meta.amountToman === 'number') {
      parts.push(
        `مبلغ: ${toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(meta.amountToman)))} تومان`,
      )
    }
    if (typeof meta.refId === 'string' && meta.refId) {
      parts.push(`کد پیگیری: ${meta.refId}`)
    }
    if (typeof meta.sourceChannel === 'string' && meta.sourceChannel) {
      parts.push(`کانال: ${meta.sourceChannel}`)
    }
    if (typeof meta.duration === 'number') {
      parts.push(`مدت: ${toPersianDigits(String(meta.duration))} دقیقه`)
    }
    if (typeof meta.startTime === 'string' && typeof meta.endTime === 'string') {
      parts.push(`بازه: ${toPersianDigits(meta.startTime)} تا ${toPersianDigits(meta.endTime)}`)
    }
  }

  return parts.length > 0 ? parts.join(' · ') : null
}

function matchesClientFilters(
  log: ActivityLogItem,
  entityType: string,
  searchText: string,
  fromDate: Date | null,
  toDate: Date | null,
): boolean {
  if (entityType && log.entityType !== entityType) return false
  const created = new Date(log.createdAt)
  if (!isNaN(created.getTime())) {
    if (fromDate && created < fromDate) return false
    if (toDate && created > toDate) return false
  }
  const q = searchText.trim().toLowerCase()
  if (q) {
    const hay = [
      log.summaryFa,
      log.actorName || '',
      log.actorPhone || '',
      log.action,
      log.entityType,
      log.entityId || '',
    ]
      .join(' ')
      .toLowerCase()
    if (!hay.includes(q)) return false
  }
  return true
}

export function ActivityLogs({
  businessId,
  initialBusinessId = '',
  compact = false,
  title = fa.auditLogs.title,
  subtitle = fa.auditLogs.subtitle,
  showHeader = true,
  showInboxLink = true,
  showDateRangeFilter = true,
  enableRealtime = true,
  onBusinessChange,
  onAccessRevoked,
}: ActivityLogsProps) {
  const [businesses, setBusinesses] = useState<ActivityLogBusiness[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState(businessId || initialBusinessId)
  const prevBusinessIdPropRef = useRef<string | undefined>(businessId)
  const [entityType, setEntityType] = useState('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState<Date | null>(null)
  const [toDate, setToDate] = useState<Date | null>(null)
  const [showDateFilters, setShowDateFilters] = useState(false)

  const [logs, setLogs] = useState<ActivityLogItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [loadingBusinesses, setLoadingBusinesses] = useState(true)
  const [fetchingLogs, setFetchingLogs] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [liveEnabled, setLiveEnabled] = useState(enableRealtime)
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'connected' | 'paused' | 'error'>(
    enableRealtime ? 'connecting' : 'paused',
  )
  const [recentIncomingIds, setRecentIncomingIds] = useState<Record<string, boolean>>({})

  const filterRef = useRef({ entityType, search, fromDate, toDate })
  filterRef.current = { entityType, search, fromDate, toDate }

  const limit = compact ? 15 : 150

  const loadLogs = useCallback(
    async (bizId: string, qOverride?: string) => {
      if (!bizId) return
      setFetchingLogs(true)
      try {
        const sp = new URLSearchParams({
          businessId: bizId,
          limit: String(limit),
        })
        if (entityType) sp.set('entityType', entityType)
        const queryText = qOverride !== undefined ? qOverride : search
        if (queryText.trim()) sp.set('q', queryText.trim())
        if (fromDate) sp.set('from', fromDate.toISOString())
        if (toDate) sp.set('to', toDate.toISOString())

        const res = await fetch(`/api/v1/audit-logs?${sp.toString()}`, {
          credentials: 'include',
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error || 'خطا در دریافت تاریخچهٔ فعالیت‌ها.')
          setLogs([])
          setTotalCount(0)
          return
        }
        setError(null)
        setLogs(Array.isArray(data.logs) ? data.logs : [])
        setTotalCount(typeof data.totalCount === 'number' ? data.totalCount : 0)
      } catch {
        setError('ارتباط با سرور برای دریافت لاگ‌ها برقرار نشد.')
      } finally {
        setFetchingLogs(false)
      }
    },
    [entityType, fromDate, limit, search, toDate],
  )

  useEffect(() => {
    let active = true
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return
        const list: ActivityLogBusiness[] = Array.isArray(data.businesses)
          ? data.businesses
          : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBusinessId((prev) =>
            prev && list.some((b) => b.id === prev) ? prev : list[0].id,
          )
        }
      })
      .catch(() => {
        if (active) setBusinesses([])
      })
      .finally(() => {
        if (active) setLoadingBusinesses(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (businessId && businessId !== prevBusinessIdPropRef.current) {
      prevBusinessIdPropRef.current = businessId
      setSelectedBusinessId(businessId)
    }
  }, [businessId])

  const handleBusinessSelect = useCallback(
    (nextId: string) => {
      setSelectedBusinessId(nextId)
      onBusinessChange?.(nextId)
    },
    [onBusinessChange],
  )

  useEffect(() => {
    if (selectedBusinessId) {
      loadLogs(selectedBusinessId)
    }
  }, [selectedBusinessId, entityType, fromDate, toDate, loadLogs])

  // Real-time SSE subscription backed by CentralEventDispatcher
  useEffect(() => {
    if (!selectedBusinessId || !liveEnabled) {
      setLiveStatus('paused')
      return
    }

    setLiveStatus('connecting')
    const sp = new URLSearchParams({ businessId: selectedBusinessId })
    if (entityType) sp.set('entityType', entityType)

    const source = new EventSource(`/api/v1/events/stream?${sp.toString()}`, {
      withCredentials: true,
    })

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as {
          type?: string
          reason?: string
          log?: ActivityLogItem
        }
        if (parsed.type === 'ready') {
          setLiveStatus('connected')
          return
        }
        if (parsed.type === 'revoked') {
          source.close()
          setLiveEnabled(false)
          setLiveStatus('paused')
          setError(
            parsed.reason ||
              'دسترسی شما به جریان رویدادهای این کسب‌وکار لغو شده است.',
          )
          onAccessRevoked?.(parsed.reason)
          return
        }
        if (parsed.type === 'event' && parsed.log) {
          const incoming = parsed.log
          const f = filterRef.current
          if (
            !matchesClientFilters(incoming, f.entityType, f.search, f.fromDate, f.toDate)
          ) {
            return
          }

          let wasInserted = false
          setLogs((prev) => {
            if (prev.some((row) => row.id === incoming.id)) return prev
            wasInserted = true
            return [incoming, ...prev].slice(0, limit)
          })
          if (wasInserted) {
            setTotalCount((count) => count + 1)
            setRecentIncomingIds((prev) => ({ ...prev, [incoming.id]: true }))
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    }

    source.onerror = () => {
      setLiveStatus('error')
    }

    return () => {
      source.close()
    }
  }, [selectedBusinessId, entityType, liveEnabled, limit, onAccessRevoked])

  const selectedBusinessName = useMemo(
    () => businesses.find((b) => b.id === selectedBusinessId)?.name || '',
    [businesses, selectedBusinessId],
  )

  const hasActiveFilters = Boolean(entityType || search.trim() || fromDate || toDate)

  const resetFilters = () => {
    setEntityType('')
    setSearch('')
    setFromDate(null)
    setToDate(null)
  }

  if (loadingBusinesses) {
    return (
      <div className="surface p-6 text-center text-sm text-slate-500">
        در حال بارگذاری...
      </div>
    )
  }

  if (businesses.length === 0) {
    if (compact) return null
    return (
      <div className="surface p-8 text-center text-sm text-slate-500">
        ابتدا یک کسب‌وکار راه‌اندازی کنید تا تمامی فعالیت‌های مدیریتی و رویدادها در این بخش ثبت شوند.
      </div>
    )
  }

  return (
    <div className="space-y-5" data-testid="activity-logs-panel">
      {showHeader && (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">کنسول حسابرسی و جریان رویدادهای کسب‌وکار</p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">{title}</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-500">{subtitle}</p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 lg:flex-nowrap">
            {showInboxLink && (
              <a
                href="/dashboard/inbox"
                className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Inbox className="h-4 w-4 text-primary" aria-hidden />
                {fa.chat.inboxNav}
              </a>
            )}
            <select
              value={selectedBusinessId}
              onChange={(e) => handleBusinessSelect(e.target.value)}
              className="field h-10 w-56 shrink-0"
              data-testid="audit-business-select"
              aria-label="انتخاب کسب‌وکار"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Filter Toolbar & Live Stream Control */}
      <div className="surface space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_ENTITY_FILTERS.map((opt) => {
              const active = entityType === opt.value
              return (
                <button
                  key={opt.value || 'ALL'}
                  type="button"
                  onClick={() => setEntityType(opt.value)}
                  data-testid={`activity-quick-filter-${opt.value || 'ALL'}`}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 text-xs sm:flex-nowrap">
            {!showHeader && (
              <select
                value={selectedBusinessId}
                onChange={(e) => handleBusinessSelect(e.target.value)}
                className="field h-8 w-44 shrink-0 text-xs"
                data-testid="audit-business-select"
                aria-label="انتخاب کسب‌وکار"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}

            <div
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-slate-600"
              data-testid="activity-live-status"
            >
              {liveStatus === 'connected' && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-600 animate-pulse" aria-hidden />
              )}
              {liveStatus === 'connecting' && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
              )}
              {liveStatus === 'error' && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-red-600" aria-hidden />
              )}
              {liveStatus === 'paused' && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-slate-300" aria-hidden />
              )}
              <span>
                {liveStatus === 'connected'
                  ? fa.activityLogs.liveConnected
                  : liveStatus === 'connecting'
                    ? fa.activityLogs.liveConnecting
                    : liveStatus === 'error'
                      ? fa.activityLogs.liveError
                      : fa.activityLogs.livePaused}
              </span>
            </div>

            {enableRealtime && (
              <button
                type="button"
                onClick={() => setLiveEnabled((v) => !v)}
                data-testid="activity-live-toggle"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                {liveEnabled ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden />
                    {fa.activityLogs.pauseLive}
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden />
                    {fa.activityLogs.resumeLive}
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              loadLogs(selectedBusinessId, search)
            }}
            className="flex items-center gap-2 md:col-span-2"
          >
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={fa.auditLogs.searchPlaceholder}
              className="field h-10 flex-1"
              data-testid="audit-search-input"
            />
            <Button type="submit" variant="outline" size="sm" aria-label="جستجو">
              <Search className="h-4 w-4" aria-hidden />
            </Button>
          </form>

          <div>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value)}
              className="field h-10"
              data-testid="audit-entity-select"
              aria-label="فیلتر بخش رویداد"
            >
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {showDateRangeFilter && (
              <button
                type="button"
                onClick={() => setShowDateFilters((v) => !v)}
                className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showDateFilters ? 'بستن بازهٔ شمسی' : 'فیلتر تاریخ شمسی'}
              </button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => loadLogs(selectedBusinessId)}
              disabled={fetchingLogs}
              className="h-10 shrink-0"
              aria-label="بروزرسانی گزارش"
            >
              <RefreshCw
                className={`h-4 w-4 ${fetchingLogs ? 'animate-spin' : ''}`}
                aria-hidden
              />
            </Button>
          </div>
        </div>

        {showDateRangeFilter && showDateFilters && (
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700">از تاریخ (شمسی)</p>
              <JalaliDatePicker value={fromDate} onChange={setFromDate} />
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700">تا تاریخ (شمسی)</p>
              <JalaliDatePicker value={toDate} onChange={setToDate} />
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => loadLogs(selectedBusinessId)}
          >
            تلاش مجدد
          </Button>
        </div>
      )}

      {/* High-Density RTL Audit Log Table */}
      <div className="table-shell overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Activity className="h-4 w-4 text-primary" aria-hidden />
            {compact ? 'رویدادهای زندهٔ کسب‌وکار' : 'رویدادهای ثبت‌شده'}
            {selectedBusinessName && (
              <span className="text-xs font-normal text-slate-500">
                · {selectedBusinessName}
              </span>
            )}
          </h2>
          <div className="flex items-center gap-3 text-xs text-slate-500 tabular-nums">
            <span>مجموع {toPersianDigits(String(totalCount))} رویداد</span>
            {compact && (
              <a
                href="/dashboard/activity-logs"
                className="font-semibold text-primary hover:underline"
              >
                مشاهدهٔ کامل
              </a>
            )}
          </div>
        </div>

        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">زمان (شمسی)</th>
              <th className="px-5 py-3 text-right font-medium">انجام‌دهنده و نقش</th>
              <th className="px-5 py-3 text-right font-medium">بخش</th>
              <th className="px-5 py-3 text-right font-medium">شرح عملیات</th>
              <th className="px-5 py-3 text-right font-medium">کد رویداد</th>
            </tr>
          </thead>
          <tbody data-testid="audit-log-table-body">
            {fetchingLogs && logs.length === 0 ? (
              Array.from({ length: compact ? 4 : 6 }).map((_, idx) => (
                <tr key={idx} className="table-row animate-pulse">
                  <td className="px-5 py-3.5">
                    <div className="h-3.5 w-28 rounded bg-slate-100" />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="h-3.5 w-24 rounded bg-slate-100" />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="h-3.5 w-16 rounded bg-slate-100" />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="h-3.5 w-64 rounded bg-slate-100" />
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="h-3.5 w-32 rounded bg-slate-100" />
                  </td>
                </tr>
              ))
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center text-xs text-slate-500">
                  <p>{hasActiveFilters ? fa.activityLogs.empty : fa.auditLogs.empty}</p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="mt-3 inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {fa.activityLogs.clearFilters}
                    </button>
                  )}
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const detailLine = formatAuditMetadataLine(log)
                const isFresh = Boolean(recentIncomingIds[log.id])
                return (
                  <tr
                    key={log.id}
                    className={`table-row transition-colors ${
                      isFresh ? 'bg-emerald-50/50' : ''
                    }`}
                    data-testid={`audit-row-${log.action}`}
                  >
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600 tabular-nums">
                      {formatDateTimeFa(log.createdAt)}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-semibold text-slate-900">
                        {log.actorName || log.actorPhone || 'مدیر کسب‌وکار'}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {ROLE_LABELS_FA[log.actorRole] || log.actorRole}
                        {log.ipAddress ? ` · ${log.ipAddress}` : ''}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-xs font-medium text-slate-700">
                      {ENTITY_LABELS_FA[log.entityType] || log.entityType}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-800">
                      <p className="font-medium">{log.summaryFa}</p>
                      {detailLine && (
                        <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                          {detailLine}
                        </p>
                      )}
                      {log.entityId && (
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400" dir="ltr">
                          #{log.entityId.slice(0, 12)}
                        </p>
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap px-5 py-3 font-mono text-[11px] text-slate-500"
                      dir="ltr"
                    >
                      {log.action}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
