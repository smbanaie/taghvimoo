// src/app/dashboard/finance/page.tsx
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Landmark, Percent, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessItem {
  id: string
  name: string
}

interface LedgerRow {
  id: string
  entryType: string
  amountToman: number
  balanceAfterToman: number
  descriptionFa?: string
  createdAt: string
}

interface PayoutRow {
  id: string
  amountToman: number
  shebaNumber: string
  status: string
  createdAt: string
}

interface FinanceSummary {
  balanceToman: number
  onlineRevenueToman: number
  cashRevenueToman: number
  totalBasePlatformFeeToman?: number
  totalPlatformFeeDiscountToman?: number
  totalPlatformFeeToman: number
  cashFeeOwedToman: number
  totalPaidOutToman: number
  feePolicy?: {
    platformFeeRateBps: number
    effectiveFeeBps: number
    platformFeeExpiresAt: string | null
    platformFeeNote: string | null
  } | null
  ledger: LedgerRow[]
  payouts: PayoutRow[]
}

function formatToman(n: number): string {
  const sign = n < 0 ? '-' : ''
  const abs = Math.abs(Math.round(n))
  return `${sign}${toPersianDigits(new Intl.NumberFormat('en-US').format(abs))} تومان`
}

function entryLabel(type: string): string {
  switch (type) {
    case 'MERCHANT_CREDIT':
      return 'واریز فروش / بازگشت'
    case 'PLATFORM_FEE_1PCT':
      return 'کارمزد ۱٪ آنلاین'
    case 'CASH_FEE_OWED':
      return 'کارمزد ۱٪ نوبت نقدی'
    case 'PAYOUT_DEBIT':
      return 'برداشت تسویه شبا'
    case 'REFERRAL_BONUS':
      return 'پاداش معرفی دوستان'
    default:
      return type
  }
}

export default function FinanceDashboardPage() {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [summary, setSummary] = useState<FinanceSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [amountToman, setAmountToman] = useState('100000')
  const [shebaNumber, setShebaNumber] = useState('')
  const loadSeqRef = useRef(0)

  const loadFinance = useCallback(async (bizId: string) => {
    if (!bizId) return
    const seq = ++loadSeqRef.current
    const res = await fetch(`/api/v1/finance?businessId=${encodeURIComponent(bizId)}`, {
      credentials: 'include',
    })
    const data = await res.json()
    if (seq !== loadSeqRef.current) return
    if (res.ok) {
      setSummary(data)
      setError(null)
    } else {
      setError(data.error || 'خطا در دریافت اطلاعات مالی.')
    }
  }, [])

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
          loadFinance(preferred)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [activeBusinessId, loadFinance])

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBusinessId) return
    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId: selectedBusinessId,
          amountToman: Number(amountToman) || 0,
          shebaNumber,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت درخواست تسویه.')
        return
      }
      setShebaNumber('')
      setNotice('درخواست تسویه شبا ثبت شد و به صف بررسی مدیر کل ارسال گردید.')
      await loadFinance(selectedBusinessId)
    } catch {
      setError('خطا در اتصال به سرور.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">دفتر مالی کل و تسویه شبا</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.finance.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.finance.subtitle}</p>
        </div>
        {businesses.length > 0 && (
          <select
            value={selectedBusinessId}
            onChange={(e) => {
              setSelectedBusinessId(e.target.value)
              loadFinance(e.target.value)
            }}
            className="field max-w-xs"
            data-testid="finance-business-select"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {summary && (
        <>
          {summary.feePolicy && summary.feePolicy.effectiveFeeBps < 100 && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950"
              data-testid="finance-fee-waiver-banner"
            >
              <div className="flex items-center gap-2 font-semibold">
                <Percent className="h-4 w-4 text-emerald-700" aria-hidden />
                <span>
                  طرح ویژهٔ کارمزد فعال: نرخ فعلی{' '}
                  {summary.feePolicy.effectiveFeeBps === 0
                    ? '۰٪ (رایگان)'
                    : `${toPersianDigits(String(Number((summary.feePolicy.effectiveFeeBps / 100).toFixed(2))))}٪`}
                  {summary.feePolicy.platformFeeNote
                    ? ` — ${summary.feePolicy.platformFeeNote}`
                    : ''}
                </span>
              </div>
              <span className="text-[11px] text-emerald-800 tabular-nums">
                {summary.feePolicy.platformFeeExpiresAt
                  ? `معتبر تا ${toPersianDigits(
                      formatJalali(
                        toJalaliDisplay(new Date(summary.feePolicy.platformFeeExpiresAt)),
                      ),
                    )}`
                  : 'بدون محدودیت زمانی'}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="surface p-5">
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Wallet className="h-4 w-4 text-primary" aria-hidden />
                {fa.finance.availableBalance}
              </p>
              <p
                className="mt-2 text-xl font-bold text-slate-900 tabular-nums"
                data-testid="wallet-balance-value"
              >
                {formatToman(summary.balanceToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">{fa.finance.onlineRevenue}</p>
              <p className="mt-2 text-xl font-bold text-emerald-700 tabular-nums">
                {formatToman(summary.onlineRevenueToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">{fa.finance.cashRevenue}</p>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {formatToman(summary.cashRevenueToman)}
              </p>
            </div>
            <div className="surface p-5">
              <p className="text-xs text-slate-500">{fa.finance.platformFee1Pct}</p>
              <p
                className="mt-2 text-xl font-bold text-amber-700 tabular-nums"
                data-testid="finance-net-fee-value"
              >
                {formatToman(summary.totalPlatformFeeToman)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                پایه ۱٪: {formatToman(summary.totalBasePlatformFeeToman ?? summary.totalPlatformFeeToman)}{' '}
                · تخفیف:{' '}
                <span className="font-semibold text-emerald-700">
                  {formatToman(summary.totalPlatformFeeDiscountToman ?? 0)}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
            <form onSubmit={handlePayoutSubmit} className="surface h-fit space-y-4 p-6">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Landmark className="h-4 w-4 text-primary" aria-hidden />
                {fa.finance.requestPayout}
              </h2>
              <div>
                <label className="field-label">مبلغ تسویه (تومان)</label>
                <input
                  type="number"
                  min={10000}
                  required
                  value={amountToman}
                  onChange={(e) => setAmountToman(e.target.value)}
                  className="field tabular-nums"
                  data-testid="payout-amount-input"
                />
              </div>
              <div>
                <label className="field-label">{fa.finance.shebaLabel}</label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={shebaNumber}
                  onChange={(e) => setShebaNumber(e.target.value.toUpperCase())}
                  placeholder="IR123456789012345678901234"
                  className="field font-mono text-xs uppercase"
                  data-testid="payout-sheba-input"
                />
              </div>
              <Button
                type="submit"
                className="w-full"
                disabled={submitting}
                data-testid="request-payout-btn"
              >
                {submitting ? 'در حال ثبت...' : 'ارسال درخواست تسویه'}
              </Button>

              {summary.payouts.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold text-slate-700">درخواست‌های تسویه اخیر</p>
                  {summary.payouts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-slate-900 tabular-nums">
                          {formatToman(p.amountToman)}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500" dir="ltr">
                          {p.shebaNumber.slice(0, 10)}...
                        </p>
                      </div>
                      <span
                        className={`font-semibold ${
                          p.status === 'PAID'
                            ? 'text-emerald-700'
                            : p.status === 'REJECTED'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {p.status === 'PAID'
                          ? 'واریز شد'
                          : p.status === 'REJECTED'
                            ? 'رد و بازگشت'
                            : 'در انتظار'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <div className="table-shell overflow-x-auto h-fit">
              <table className="w-full">
                <thead className="table-head">
                  <tr>
                    <th className="px-5 py-3 text-right font-medium">شرح تراکنش</th>
                    <th className="px-5 py-3 text-right font-medium">تاریخ شمسی</th>
                    <th className="px-5 py-3 text-right font-medium">مبلغ</th>
                    <th className="px-5 py-3 text-right font-medium">مانده</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.ledger.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-12 text-center text-sm text-slate-500">
                        هنوز ردیف مالی ثبت نشده است.
                      </td>
                    </tr>
                  ) : (
                    summary.ledger.map((row) => (
                      <tr key={row.id} className="table-row">
                        <td className="px-5 py-3.5 text-xs">
                          <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {row.amountToman >= 0 ? (
                              <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" aria-hidden />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                            )}
                            {entryLabel(row.entryType)}
                          </span>
                          {row.descriptionFa && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{row.descriptionFa}</p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 tabular-nums">
                          {toPersianDigits(formatJalali(toJalaliDisplay(new Date(row.createdAt))))}
                        </td>
                        <td
                          className={`whitespace-nowrap px-5 py-3.5 text-xs font-bold tabular-nums ${
                            row.amountToman >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          <bdi dir="ltr">
                            {row.amountToman < 0 ? '−' : ''}
                            {toPersianDigits(
                              new Intl.NumberFormat('en-US').format(Math.abs(Math.round(row.amountToman))),
                            )}
                          </bdi>{' '}
                          تومان
                        </td>
                        <td className="px-5 py-3.5 text-xs font-semibold text-slate-800 tabular-nums">
                          {formatToman(row.balanceAfterToman)}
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
