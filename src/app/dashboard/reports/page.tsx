// src/app/dashboard/reports/page.tsx
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BarChart3, CalendarRange, Download, Percent, TrendingUp, UserPlus, XCircle } from 'lucide-react'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessItem {
  id: string
  name: string
}

interface BranchItem {
  id: string
  name: string
}

interface StaffItem {
  id: string
  displayName: string
}

interface ReportData {
  summary: {
    totalBookings: number
    activeBookings: number
    confirmedCount: number
    pendingApprovalCount: number
    cancelledOrRejectedCount: number
    grossRevenueToman: number
    discountToman: number
    netRevenueToman: number
    onlineRevenueToman: number
    cashRevenueToman: number
    membershipBookingsCount: number
    basePlatformFeeToman?: number
    platformFeeDiscountToman?: number
    platformFee1PctToman: number
    merchantNetToman: number
  }
  byStaff: Array<{
    staffId: string
    staffName: string
    bookingsCount: number
    netRevenueToman: number
    platformFeeToman: number
  }>
  byService: Array<{
    serviceId: string
    titleFa: string
    bookingsCount: number
    netRevenueToman: number
  }>
}

interface FeePolicyInfo {
  platformFeeRateBps: number
  effectiveFeeBps: number
  platformFeeExpiresAt: string | null
  platformFeeNote: string | null
}

interface BusinessMonthlyRow {
  monthKey: string
  monthLabelFa: string
  newCustomersCount: number
  newMembershipsCount: number
  membershipRevenueToman: number
  totalBookings: number
  confirmedBookings: number
  pendingApprovalBookings: number
  cancelledBookings: number
  rejectedBookings: number
  cancellationRatePct: number
  grossRevenueToman: number
  discountToman: number
  netRevenueToman: number
  onlineRevenueToman: number
  cashRevenueToman: number
  basePlatformFeeToman: number
  platformFeeDiscountToman: number
  platformFee1PctToman: number
  merchantNetToman: number
  payoutRequestedToman: number
}

interface MonthlyReportResponse {
  feePolicy?: FeePolicyInfo | null
  months: BusinessMonthlyRow[]
  totals: {
    newCustomersCount: number
    newMembershipsCount: number
    membershipRevenueToman: number
    totalBookings: number
    confirmedBookings: number
    cancelledOrRejectedCount: number
    cancellationRatePct: number
    grossRevenueToman: number
    discountToman: number
    netRevenueToman: number
    onlineRevenueToman: number
    cashRevenueToman: number
    basePlatformFeeToman: number
    platformFeeDiscountToman: number
    platformFee1PctToman: number
    merchantNetToman: number
    payoutRequestedToman: number
    revenueGrowthPct: number | null
    bookingsGrowthPct: number | null
  }
}

function formatToman(n: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(n)))} تومان`
}

export default function ReportsDashboardPage() {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [branches, setBranches] = useState<BranchItem[]>([])
  const [staff, setStaff] = useState<StaffItem[]>([])

  const [branchId, setBranchId] = useState('')
  const [staffMemberId, setStaffMemberId] = useState('')
  const [fromDate, setFromDate] = useState<Date | null>(null)
  const [toDate, setToDate] = useState<Date | null>(null)
  const [showDateFilters, setShowDateFilters] = useState(false)
  const [monthsWindow, setMonthsWindow] = useState(6)

  const [report, setReport] = useState<ReportData | null>(null)
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReportResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const reportSeqRef = useRef(0)

  const loadFilters = useCallback(async (bizId: string) => {
    try {
      const [bRes, sRes] = await Promise.all([
        fetch(`/api/v1/businesses/${encodeURIComponent(bizId)}/branches`, {
          credentials: 'include',
        }),
        fetch(`/api/v1/businesses/${encodeURIComponent(bizId)}/staff`, {
          credentials: 'include',
        }),
      ])
      const [bData, sData] = await Promise.all([
        bRes.ok ? bRes.json() : { branches: [] },
        sRes.ok ? sRes.json() : { staff: [] },
      ])
      setBranches(Array.isArray(bData.branches) ? bData.branches : [])
      setStaff(Array.isArray(sData.staff) ? sData.staff : [])
    } catch {
      setBranches([])
      setStaff([])
    }
  }, [])

  const buildQuery = useCallback(
    (bizId: string) => {
      const sp = new URLSearchParams({ businessId: bizId })
      if (branchId) sp.set('branchId', branchId)
      if (staffMemberId) sp.set('staffMemberId', staffMemberId)
      if (fromDate) sp.set('from', fromDate.toISOString())
      if (toDate) sp.set('to', toDate.toISOString())
      return sp.toString()
    },
    [branchId, staffMemberId, fromDate, toDate],
  )

  const buildMonthlyQuery = useCallback(
    (bizId: string) => {
      const sp = new URLSearchParams({
        businessId: bizId,
        months: String(monthsWindow),
      })
      if (branchId) sp.set('branchId', branchId)
      if (staffMemberId) sp.set('staffMemberId', staffMemberId)
      return sp.toString()
    },
    [branchId, staffMemberId, monthsWindow],
  )

  const loadReport = useCallback(
    async (bizId: string) => {
      if (!bizId) return
      const seq = ++reportSeqRef.current
      const [res, mRes] = await Promise.all([
        fetch(`/api/v1/reports?${buildQuery(bizId)}`, { credentials: 'include' }),
        fetch(`/api/v1/reports/monthly?${buildMonthlyQuery(bizId)}`, { credentials: 'include' }),
      ])
      const [data, mData] = await Promise.all([res.json(), mRes.json()])
      if (seq !== reportSeqRef.current) return
      if (res.ok) setReport(data)
      if (mRes.ok) setMonthlyReport(mData)
    },
    [buildMonthlyQuery, buildQuery],
  )

  const { activeBusinessId } = useWorkspace()

  useEffect(() => {
    let active = true
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return
        const list: BusinessItem[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          const preferred =
            activeBusinessId && list.some((b) => b.id === activeBusinessId)
              ? activeBusinessId
              : list[0].id
          setSelectedBusinessId(preferred)
          loadFilters(preferred)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [activeBusinessId, loadFilters])

  useEffect(() => {
    if (selectedBusinessId) {
      loadReport(selectedBusinessId)
    }
  }, [selectedBusinessId, loadReport])

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  const maxMonthlyNet = Math.max(
    1,
    ...(monthlyReport?.months.map((m) => m.netRevenueToman) ?? [0]),
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">گزارش‌های مدیریتی و عملکرد پرسنل</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.reports.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.reports.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {businesses.length > 0 && (
            <select
              value={selectedBusinessId}
              onChange={(e) => {
                setSelectedBusinessId(e.target.value)
                setBranchId('')
                setStaffMemberId('')
                loadFilters(e.target.value)
              }}
              className="field max-w-xs"
              data-testid="reports-business-select"
            >
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          {selectedBusinessId && (
            <a
              href={`/api/v1/reports?${buildQuery(selectedBusinessId)}&format=csv`}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
              data-testid="export-csv-link"
            >
              <Download className="h-4 w-4 text-primary" aria-hidden />
              {fa.reports.exportCsv}
            </a>
          )}
        </div>
      </div>

      {selectedBusinessId && (
        <div className="surface space-y-4 p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="field-label">شعبه</label>
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="field"
              >
                <option value="">همه شعبه‌ها</option>
                {branches.map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">متخصص / پرسنل</label>
              <select
                value={staffMemberId}
                onChange={(e) => setStaffMemberId(e.target.value)}
                className="field"
              >
                <option value="">همه متخصصان</option>
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setShowDateFilters((v) => !v)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {showDateFilters ? 'بستن بازهٔ شمسی' : 'فیلتر بازهٔ تاریخ شمسی'}
              </button>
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
      )}

      {/* Monthly Executive Management Report */}
      {monthlyReport && (
        <section className="space-y-4" data-testid="business-monthly-report-section">
          <div className="surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <CalendarRange className="h-4 w-4 text-primary" aria-hidden />
                  {fa.monthlyReports.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">{fa.monthlyReports.subtitle}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={monthsWindow}
                  onChange={(e) => setMonthsWindow(Number(e.target.value))}
                  className="field h-10 w-auto text-xs"
                  data-testid="monthly-window-select"
                >
                  <option value={3}>۳ ماه اخیر</option>
                  <option value={6}>۶ ماه اخیر</option>
                  <option value={12}>۱۲ ماه اخیر</option>
                </select>
                {selectedBusinessId && (
                  <a
                    href={`/api/v1/reports/monthly?${buildMonthlyQuery(selectedBusinessId)}&format=csv`}
                    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50"
                    data-testid="export-monthly-csv-link"
                  >
                    <Download className="h-4 w-4 text-primary" aria-hidden />
                    {fa.monthlyReports.exportCsv}
                  </a>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>ثبت‌نام مشتریان جدید</span>
                  <UserPlus className="h-4 w-4 text-primary" aria-hidden />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                  {toPersianDigits(String(monthlyReport.totals.newCustomersCount))}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {toPersianDigits(String(monthlyReport.totals.newMembershipsCount))} عضویت باشگاه
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>نرخ لغو و رد نوبت‌ها</span>
                  <XCircle className="h-4 w-4 text-red-600" aria-hidden />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                  {toPersianDigits(String(monthlyReport.totals.cancellationRatePct))}٪
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  {toPersianDigits(String(monthlyReport.totals.cancelledOrRejectedCount))} از{' '}
                  {toPersianDigits(String(monthlyReport.totals.totalBookings))} نوبت
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>درآمد خالص دوره</span>
                  <TrendingUp className="h-4 w-4 text-emerald-600" aria-hidden />
                </div>
                <p className="mt-2 text-lg font-bold text-emerald-700 tabular-nums">
                  {formatToman(monthlyReport.totals.netRevenueToman)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  سهم کسب‌وکار: {formatToman(monthlyReport.totals.merchantNetToman)}
                </p>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>کارمزد خالص کسری پلتفرم</span>
                  <BarChart3 className="h-4 w-4 text-amber-600" aria-hidden />
                </div>
                <p
                  className="mt-2 text-lg font-bold text-amber-700 tabular-nums"
                  data-testid="monthly-net-fee-value"
                >
                  {formatToman(monthlyReport.totals.platformFee1PctToman)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                  پایه ۱٪: {formatToman(monthlyReport.totals.basePlatformFeeToman)} · تخفیف:{' '}
                  <span className="font-semibold text-emerald-700">
                    {formatToman(monthlyReport.totals.platformFeeDiscountToman)}
                  </span>
                </p>
              </div>
            </div>

            {monthlyReport.feePolicy && monthlyReport.feePolicy.effectiveFeeBps < 100 && (
              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950"
                data-testid="reports-fee-waiver-banner"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <Percent className="h-4 w-4 text-emerald-700" aria-hidden />
                  <span>
                    طرح ویژهٔ کارمزد فعال: نرخ فعلی{' '}
                    {monthlyReport.feePolicy.effectiveFeeBps === 0
                      ? '۰٪ (رایگان)'
                      : `${toPersianDigits(String(Number((monthlyReport.feePolicy.effectiveFeeBps / 100).toFixed(2))))}٪`}
                    {monthlyReport.feePolicy.platformFeeNote
                      ? ` — ${monthlyReport.feePolicy.platformFeeNote}`
                      : ''}
                  </span>
                </div>
                <span className="text-[11px] text-emerald-800 tabular-nums">
                  {monthlyReport.feePolicy.platformFeeExpiresAt
                    ? `معتبر تا ${toPersianDigits(
                        formatJalali(
                          toJalaliDisplay(new Date(monthlyReport.feePolicy.platformFeeExpiresAt)),
                        ),
                      )}`
                    : 'بدون محدودیت زمانی'}
                </span>
              </div>
            )}

            {/* Clean proportional monthly revenue bar strip */}
            <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-6">
              {monthlyReport.months.slice(-6).map((m) => {
                const ratio = Math.round((m.netRevenueToman / maxMonthlyNet) * 100)
                return (
                  <div key={m.monthKey} className="rounded-xl border border-slate-100 p-3">
                    <div className="flex h-16 items-end">
                      <div
                        className="w-full rounded-md bg-primary/80 transition-all"
                        style={{ height: `${Math.max(ratio, m.totalBookings > 0 ? 12 : 4)}%` }}
                      />
                    </div>
                    <p className="mt-2 truncate text-[11px] font-semibold text-slate-700">
                      {m.monthLabelFa}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {toPersianDigits(String(m.totalBookings))} نوبت
                    </p>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="table-shell overflow-x-auto">
            <table className="w-full">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-3 text-right font-medium">ماه شمسی</th>
                  <th className="px-4 py-3 text-right font-medium">مشتریان جدید</th>
                  <th className="px-4 py-3 text-right font-medium">عضویت جدید</th>
                  <th className="px-4 py-3 text-right font-medium">کل / تاییدشده</th>
                  <th className="px-4 py-3 text-right font-medium">لغو و رد (نرخ)</th>
                  <th className="px-4 py-3 text-right font-medium">درآمد خالص</th>
                  <th className="px-4 py-3 text-right font-medium">آنلاین / نقدی</th>
                  <th className="px-4 py-3 text-right font-medium">کارمزد پایه ۱٪</th>
                  <th className="px-4 py-3 text-right font-medium">تخفیف کارمزد</th>
                  <th className="px-4 py-3 text-right font-medium">کارمزد خالص کسری</th>
                </tr>
              </thead>
              <tbody data-testid="monthly-report-table-body">
                {monthlyReport.months
                  .slice()
                  .reverse()
                  .map((m) => {
                    const cancelled = m.cancelledBookings + m.rejectedBookings
                    return (
                      <tr key={m.monthKey} className="table-row">
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs font-semibold text-slate-900">
                          {m.monthLabelFa}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-primary tabular-nums">
                          {toPersianDigits(String(m.newCustomersCount))}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                          {toPersianDigits(String(m.newMembershipsCount))}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                          {toPersianDigits(String(m.totalBookings))} ·{' '}
                          <span className="text-emerald-700">
                            {toPersianDigits(String(m.confirmedBookings))}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-red-700 tabular-nums">
                          {toPersianDigits(String(cancelled))} ({toPersianDigits(String(m.cancellationRatePct))}٪)
                        </td>
                        <td className="px-4 py-3.5 text-xs font-bold text-emerald-700 tabular-nums">
                          {formatToman(m.netRevenueToman)}
                        </td>
                        <td className="px-4 py-3.5 text-[11px] text-slate-600 tabular-nums">
                          {formatToman(m.onlineRevenueToman)} / {formatToman(m.cashRevenueToman)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700 tabular-nums">
                          {formatToman(m.basePlatformFeeToman)}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-primary tabular-nums">
                          {formatToman(m.platformFeeDiscountToman)}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-amber-700 tabular-nums">
                          {formatToman(m.platformFee1PctToman)}
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <div className="surface p-5">
              <p className="text-xs text-slate-500">نوبت‌های فعال</p>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {toPersianDigits(String(report.summary.activeBookings))}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">درآمد خالص کل</p>
              <p className="mt-2 text-lg font-bold text-emerald-700 tabular-nums">
                {formatToman(report.summary.netRevenueToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">کارمزد پایه ۱٪</p>
              <p className="mt-2 text-lg font-bold text-slate-800 tabular-nums">
                {formatToman(report.summary.basePlatformFeeToman ?? report.summary.platformFee1PctToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">تخفیف کارمزد پلتفرم</p>
              <p className="mt-2 text-lg font-bold text-primary tabular-nums">
                {formatToman(report.summary.platformFeeDiscountToman ?? 0)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">کارمزد خالص کسری</p>
              <p className="mt-2 text-lg font-bold text-amber-700 tabular-nums">
                {formatToman(report.summary.platformFee1PctToman)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="table-shell overflow-x-auto">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <BarChart3 className="h-4 w-4 text-primary" aria-hidden />
                  عملکرد به تفکیک متخصص
                </h2>
              </div>
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3 text-right font-medium">نام متخصص</th>
                    <th className="px-5 py-3 text-right font-medium">تعداد نوبت</th>
                    <th className="px-5 py-3 text-right font-medium">فروش خالص</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byStaff.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-5 py-10 text-center text-xs text-slate-500">
                        داده‌ای ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    report.byStaff.map((st) => (
                      <tr key={st.staffId} className="table-row">
                        <td className="px-5 py-3.5 text-xs font-semibold text-slate-900">
                          {st.staffName}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                          {toPersianDigits(String(st.bookingsCount))}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-bold text-emerald-700 tabular-nums">
                          {formatToman(st.netRevenueToman)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="table-shell overflow-x-auto">
              <div className="border-b border-slate-100 px-5 py-4">
                <h2 className="text-sm font-bold text-slate-900">عملکرد به تفکیک خدمت</h2>
              </div>
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3 text-right font-medium">عنوان خدمت</th>
                    <th className="px-5 py-3 text-right font-medium">تعداد نوبت</th>
                    <th className="px-5 py-3 text-right font-medium">فروش خالص</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byService.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-5 py-10 text-center text-xs text-slate-500">
                        داده‌ای ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    report.byService.map((sv) => (
                      <tr key={sv.serviceId} className="table-row">
                        <td className="px-5 py-3.5 text-xs font-semibold text-slate-900">
                          {sv.titleFa}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                          {toPersianDigits(String(sv.bookingsCount))}
                        </td>
                        <td className="px-5 py-3.5 text-xs font-bold text-slate-900 tabular-nums">
                          {formatToman(sv.netRevenueToman)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
