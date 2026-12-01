// src/app/dashboard/reports/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Download } from 'lucide-react'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { toPersianDigits } from '@/lib/jalali/adapter'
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

  const [report, setReport] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)

  const loadFilters = useCallback(async (bizId: string) => {
    const [bRes, sRes] = await Promise.all([
      fetch(`/api/v1/branches?businessId=${encodeURIComponent(bizId)}`, { credentials: 'include' }),
      fetch(`/api/v1/staff?businessId=${encodeURIComponent(bizId)}`, { credentials: 'include' }),
    ])
    const [bData, sData] = await Promise.all([bRes.json(), sRes.json()])
    setBranches(Array.isArray(bData.branches) ? bData.branches : [])
    setStaff(Array.isArray(sData.staff) ? sData.staff : [])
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

  const loadReport = useCallback(
    async (bizId: string) => {
      if (!bizId) return
      const res = await fetch(`/api/v1/reports?${buildQuery(bizId)}`, {
        credentials: 'include',
      })
      const data = await res.json()
      if (res.ok) setReport(data)
    },
    [buildQuery],
  )

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        const list: BusinessItem[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBusinessId(list[0].id)
          loadFilters(list[0].id)
        }
      })
      .finally(() => setLoading(false))
  }, [loadFilters])

  useEffect(() => {
    if (selectedBusinessId) {
      loadReport(selectedBusinessId)
    }
  }, [selectedBusinessId, loadReport])

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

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
        <div className="surface p-5 space-y-4">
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

      {report && (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
              <p className="text-xs text-slate-500">تخفیف اعطاشده</p>
              <p className="mt-2 text-lg font-bold text-slate-800 tabular-nums">
                {formatToman(report.summary.discountToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">کارمزد ۱٪ پلتفرم</p>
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
