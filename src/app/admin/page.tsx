// src/app/admin/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarRange, Download, Eye, EyeOff, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import { toPersianDigits } from '@/lib/jalali/adapter'
import type { BusinessRecord } from '@/lib/tenants/types'
import { fa } from '@/lib/translations/fa'

type AdminBusiness = BusinessRecord & {
  categoryNameFa: string
  branchCount: number
  staffCount: number
  serviceCount: number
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
    platformFee1PctToman: number
    totalRegisteredUsers: number
    totalRegisteredBusinesses: number
  }
}

export default function SuperAdminPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [businesses, setBusinesses] = useState<AdminBusiness[]>([])
  const [payouts, setPayouts] = useState<AdminPayout[]>([])
  const [financeMetrics, setFinanceMetrics] = useState({
    totalGrossToman: 0,
    totalPlatformFee1PctToman: 0,
    pendingPayoutsCount: 0,
    verifiedTransactionsCount: 0,
  })
  const [stats, setStats] = useState({
    totalBusinesses: 0,
    activeBusinesses: 0,
    publicBusinesses: 0,
    suspendedBusinesses: 0,
    totalBranches: 0,
    totalStaff: 0,
  })
  const [monthlyReport, setMonthlyReport] = useState<PlatformMonthlyReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
    } catch {
      setError('خطا در دریافت اطلاعات پنل مدیریت کل.')
    } finally {
      setLoading(false)
    }
  }, [])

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
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
                <p className="text-xs text-slate-500">شعبه‌های ثبت‌شده</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {toPersianDigits(String(stats.totalBranches))}
                </p>
              </div>
              <div className="surface p-5">
                <p className="text-xs text-slate-500">کل پرسنل و متخصصان</p>
                <p className="mt-2 text-2xl font-bold tabular-nums">
                  {toPersianDigits(String(stats.totalStaff))}
                </p>
              </div>
            </div>

            <div className="table-shell overflow-x-auto">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3 text-right font-medium">نام کسب‌وکار</th>
                    <th className="px-5 py-3 text-right font-medium">دسته‌بندی</th>
                    <th className="px-5 py-3 text-right font-medium">آدرس</th>
                    <th className="px-5 py-3 text-right font-medium">آمار</th>
                    <th className="px-5 py-3 text-right font-medium">نمایش در جستجو</th>
                    <th className="px-5 py-3 text-right font-medium">وضعیت</th>
                    <th className="px-5 py-3 text-center font-medium">مدیریت</th>
                  </tr>
                </thead>
                <tbody>
                  {businesses.map((biz) => (
                    <tr key={biz.id} className="table-row">
                      <td className="px-5 py-4 font-semibold text-slate-900">{biz.name}</td>
                      <td className="px-5 py-4 text-xs text-slate-600">{biz.categoryNameFa}</td>
                      <td className="px-5 py-4 font-mono text-xs text-primary" dir="ltr">
                        <a href={`/${biz.slug}`} className="hover:underline">
                          /{biz.slug}
                        </a>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 tabular-nums">
                        {toPersianDigits(String(biz.branchCount))} شعبه ·{' '}
                        {toPersianDigits(String(biz.staffCount))} متخصص
                      </td>
                      <td className="px-5 py-4 text-xs">
                        {biz.isPublic ? (
                          <span className="font-semibold text-emerald-700">عمومی</span>
                        ) : (
                          <span className="font-semibold text-slate-500">خصوصی</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs">
                        <span
                          className={`font-semibold ${
                            biz.status === 'ACTIVE' ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {biz.status === 'ACTIVE' ? 'فعال' : 'معلق'}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => moderate(biz.id, { isPublic: !biz.isPublic })}
                          >
                            {biz.isPublic ? (
                              <>
                                <EyeOff className="ml-1 h-3.5 w-3.5" aria-hidden />
                                مخفی کردن
                              </>
                            ) : (
                              <>
                                <Eye className="ml-1 h-3.5 w-3.5" aria-hidden />
                                عمومی کردن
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
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">حجم کل تراکنش‌های تاییدشده</p>
                  <p className="mt-2 text-lg font-bold text-slate-900 tabular-nums">
                    {toPersianDigits(
                      new Intl.NumberFormat('en-US').format(financeMetrics.totalGrossToman),
                    )}{' '}
                    تومان
                  </p>
                </div>
                <div className="surface p-5">
                  <p className="text-xs text-slate-500">درآمد کارمزد ۱٪ پلتفرم</p>
                  <p
                    className="mt-2 text-lg font-bold text-emerald-700 tabular-nums"
                    data-testid="admin-1pct-commission"
                  >
                    {toPersianDigits(
                      new Intl.NumberFormat('en-US').format(
                        financeMetrics.totalPlatformFee1PctToman,
                      ),
                    )}{' '}
                    تومان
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
                            {toPersianDigits(new Intl.NumberFormat('en-US').format(p.amountToman))}{' '}
                            تومان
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

                    <div className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50/50 p-4 md:grid-cols-4">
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
                        <p className="text-[11px] text-slate-500">درآمد خالص ۶ ماه</p>
                        <p className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                          {toPersianDigits(
                            new Intl.NumberFormat('en-US').format(
                              monthlyReport.totals.netRevenueToman,
                            ),
                          )}{' '}
                          تومان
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
                          <th className="px-4 py-3 text-right font-medium">کارمزد ۱٪</th>
                        </tr>
                      </thead>
                      <tbody>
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
                                {toPersianDigits(
                                  new Intl.NumberFormat('en-US').format(m.netRevenueToman),
                                )}{' '}
                                تومان
                              </td>
                              <td className="px-4 py-3 text-xs font-semibold text-amber-700 tabular-nums">
                                {toPersianDigits(
                                  new Intl.NumberFormat('en-US').format(m.platformFee1PctToman),
                                )}{' '}
                                تومان
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
