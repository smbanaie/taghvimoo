// src/app/dashboard/audit-logs/page.tsx
// Business Admin / Staff Audit Trail panel — displays every recorded action for the selected business.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { History, Inbox, RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessItem {
  id: string
  name: string
}

interface AuditLogItem {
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

const ENTITY_OPTIONS = [
  { value: '', label: 'همهٔ بخش‌ها' },
  { value: 'BUSINESS', label: 'تنظیمات و کارمزد کسب‌وکار' },
  { value: 'BRANCH', label: 'شعبه‌ها' },
  { value: 'STAFF', label: 'پرسنل و متخصصان' },
  { value: 'SERVICE', label: 'خدمات و رویدادها' },
  { value: 'INTAKE_FORM', label: 'فرم اطلاعات پیش از رزرو' },
  { value: 'BOOKING', label: 'نوبت‌ها و رزروها' },
  { value: 'PAYMENT', label: 'پرداخت‌های آنلاین' },
  { value: 'RESCHEDULE_REQUEST', label: 'درخواست تغییر زمان' },
  { value: 'COUPON', label: 'کدهای تخفیف' },
  { value: 'MEMBERSHIP_PLAN', label: 'پلن‌های عضویت باشگاه' },
  { value: 'PAYOUT', label: 'درخواست تسویه شبا' },
  { value: 'FINANCE', label: 'مالی و تایید تسویه' },
  { value: 'MEDIA', label: 'تصویر هدر صفحه' },
  { value: 'CLIENT_NOTE', label: 'یادداشت‌های خصوصی' },
  { value: 'CHAT_MESSAGE', label: 'صندوق پیام' },
  { value: 'AVAILABILITY', label: 'ساعت کار' },
]

const ROLE_LABELS_FA: Record<string, string> = {
  SUPER_ADMIN: 'ادمین کل پلتفرم',
  OWNER: 'مالک',
  ADMIN: 'مدیر',
  BRANCH_MANAGER: 'مدیر شعبه',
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
      hour12: false,
    }).format(d),
  )
  return `${jalali} · ${time}`
}

function formatAuditMetadataLine(log: AuditLogItem): string | null {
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

export default function BusinessAuditLogsPage() {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [entityType, setEntityType] = useState('')
  const [search, setSearch] = useState('')
  const [fromDate, setFromDate] = useState<Date | null>(null)
  const [toDate, setToDate] = useState<Date | null>(null)
  const [showDateFilters, setShowDateFilters] = useState(false)

  const [logs, setLogs] = useState<AuditLogItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [fetchingLogs, setFetchingLogs] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadLogs = useCallback(
    async (bizId: string, qOverride?: string) => {
      if (!bizId) return
      setFetchingLogs(true)
      try {
        const sp = new URLSearchParams({ businessId: bizId, limit: '150' })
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
    [entityType, fromDate, search, toDate],
  )

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        const list: BusinessItem[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBusinessId(list[0].id)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (selectedBusinessId) {
      loadLogs(selectedBusinessId)
    }
  }, [selectedBusinessId, entityType, fromDate, toDate, loadLogs])

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">کنسول حسابرسی و رهگیری عملیات</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.auditLogs.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{fa.auditLogs.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/dashboard/inbox"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Inbox className="h-4 w-4 text-primary" aria-hidden />
            {fa.chat.inboxNav}
          </a>
          {businesses.length > 0 && (
            <select
              value={selectedBusinessId}
              onChange={(e) => setSelectedBusinessId(e.target.value)}
              className="field max-w-xs"
              data-testid="audit-business-select"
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

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-slate-500">
          ابتدا یک کسب‌وکار راه‌اندازی کنید تا تمامی فعالیت‌های مدیریتی در این بخش ثبت شوند.
        </div>
      ) : (
        <>
          <div className="surface space-y-4 p-5">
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
                  className="field h-11 flex-1"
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
                  className="field h-11"
                  data-testid="audit-entity-select"
                >
                  {ENTITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDateFilters((v) => !v)}
                  className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {showDateFilters ? 'بستن بازهٔ شمسی' : 'فیلتر تاریخ شمسی'}
                </button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => loadLogs(selectedBusinessId)}
                  disabled={fetchingLogs}
                  className="h-11"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${fetchingLogs ? 'animate-spin' : ''}`}
                    aria-hidden
                  />
                </Button>
              </div>
            </div>

            {showDateFilters && (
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
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="table-shell overflow-x-auto">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <History className="h-4 w-4 text-primary" aria-hidden />
                رویدادهای ثبت‌شده
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                مجموع {toPersianDigits(String(totalCount))} رویداد
              </span>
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
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-xs text-slate-500">
                      {fa.auditLogs.empty}
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="table-row" data-testid={`audit-row-${log.action}`}>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                        {formatDateTimeFa(log.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-semibold text-slate-900">
                          {log.actorName || log.actorPhone || 'مدیر کسب‌وکار'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {ROLE_LABELS_FA[log.actorRole] || log.actorRole}
                          {log.ipAddress ? ` · ${log.ipAddress}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs font-medium text-slate-700">
                        {ENTITY_LABELS_FA[log.entityType] || log.entityType}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-800">
                        <p className="font-medium">{log.summaryFa}</p>
                        {(() => {
                          const detailLine = formatAuditMetadataLine(log)
                          return detailLine ? (
                            <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
                              {detailLine}
                            </p>
                          ) : null
                        })()}
                        {log.entityId && (
                          <p className="mt-0.5 font-mono text-[10px] text-slate-400" dir="ltr">
                            #{log.entityId.slice(0, 12)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-[11px] text-slate-500" dir="ltr">
                        {log.action}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
