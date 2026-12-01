// src/app/pay/[authority]/page.tsx
'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CheckCircle2, CreditCard, ShieldCheck, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toPersianDigits } from '@/lib/jalali/adapter'

interface TxDetails {
  id: string
  bookingId: string | null
  membershipPlanId: string | null
  businessId: string
  gateway: string
  authority: string
  refId: string | null
  amountToman: number
  platformFeeToman: number
  merchantNetToman: number
  status: string
}

function formatToman(amount: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(amount))} تومان`
}

function SandboxPaymentContent({ authority }: { authority: string }) {
  const searchParams = useSearchParams()

  const [tx, setTx] = useState<TxDetails | null>(null)
  const [businessName, setBusinessName] = useState('')
  const [businessSlug, setBusinessSlug] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [replayBanner, setReplayBanner] = useState(false)

  const loadTransaction = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/v1/payments/initiate?authority=${encodeURIComponent(authority)}`,
      )
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'تراکنش یافت نشد.')
        return
      }
      setTx(data.transaction)
      setBusinessName(data.businessName || 'کسب‌وکار')
      setBusinessSlug(data.businessSlug || '')
      setError(null)
    } catch {
      setError('خطا در دریافت اطلاعات تراکنش.')
    } finally {
      setLoading(false)
    }
  }, [authority])

  useEffect(() => {
    loadTransaction()
    const verifiedFlag = searchParams.get('verified')
    if (verifiedFlag === '1') {
      setNotice('پرداخت با موفقیت تایید و در دفتر مالی ثبت شد.')
    } else if (verifiedFlag === '0') {
      setError('پرداخت ناموفق یا توسط کاربر لغو شد.')
    }
  }, [loadTransaction, searchParams])

  const handleVerify = async (status: 'OK' | 'NOK') => {
    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authority, status }),
      })
      const data = await res.json()
      if (data.transaction) {
        setTx(data.transaction)
      }
      if (!res.ok || !data.verified) {
        setError(data.error || 'پرداخت تایید نشد.')
        return
      }
      if (data.idempotentReplay) {
        setReplayBanner(true)
      }
      setNotice('پرداخت با موفقیت تایید شد و سهم ۹۹٪ پذیرنده در کیف پول ثبت گردید.')
    } catch {
      setError('خطا در برقراری ارتباط با درگاه پرداخت.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      {loading ? (
        <div className="surface p-8 text-center text-sm text-slate-500">
          در حال دریافت جزئیات تراکنش...
        </div>
      ) : !tx ? (
        <div className="surface p-8 text-center">
          <XCircle className="mx-auto h-10 w-10 text-red-600" aria-hidden />
          <h1 className="mt-3 text-lg font-bold">{error || 'تراکنش یافت نشد.'}</h1>
          <a
            href="/"
            className="mt-5 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
          >
            بازگشت به خانه
          </a>
        </div>
      ) : (
        <div className="surface overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/70 p-6">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <CreditCard className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-xs text-slate-500">پذیرنده</p>
                <h1 className="text-lg font-bold text-slate-900">{businessName}</h1>
              </div>
            </div>
          </div>

          <div className="space-y-5 p-6">
            {notice && (
              <div
                data-testid="payment-success-banner"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
                <div>
                  <p className="font-semibold">{notice}</p>
                  {replayBanner && (
                    <p className="mt-1 text-xs text-emerald-700">
                      این تراکنش قبلاً تایید شده بود و به صورت یکتا (Idempotent) بدون کسر مجدد
                      ثبت باقی ماند.
                    </p>
                  )}
                </div>
              </div>
            )}

            {error && (
              <div
                data-testid="payment-error-banner"
                className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm">
              <p className="flex justify-between">
                <span className="text-slate-500">شناسه تراکنش (Authority)</span>
                <span className="font-mono text-xs text-slate-800" dir="ltr">
                  {tx.authority}
                </span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-500">درگاه</span>
                <span className="font-medium text-slate-800">{tx.gateway}</span>
              </p>
              <p className="flex justify-between">
                <span className="text-slate-500">مبلغ قابل پرداخت</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatToman(tx.amountToman)}
                </span>
              </p>
              <p className="flex justify-between text-xs text-slate-500">
                <span>سهم کارمزد ۱٪ پلتفرم</span>
                <span className="tabular-nums">{formatToman(tx.platformFeeToman)}</span>
              </p>
              <p className="flex justify-between text-xs text-slate-500">
                <span>واریز خالص به کیف پول کسب‌وکار (۹۹٪)</span>
                <span className="tabular-nums">{formatToman(tx.merchantNetToman)}</span>
              </p>
              {tx.refId && (
                <p className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-500">کد پیگیری بانکی</span>
                  <span
                    className="font-mono text-xs font-bold text-emerald-700"
                    dir="ltr"
                    data-testid="payment-ref-id"
                  >
                    {tx.refId}
                  </span>
                </p>
              )}
            </div>

            {tx.status === 'INITIATED' ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />
                  <span>محیط شبیه‌ساز امن درگاه پرداخت جهت تایید تراکنش</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    size="lg"
                    className="flex-1 whitespace-nowrap"
                    disabled={submitting}
                    onClick={() => handleVerify('OK')}
                    data-testid="sandbox-pay-success-btn"
                  >
                    {submitting ? 'در حال تایید...' : 'پرداخت موفق و تکمیل'}
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="whitespace-nowrap"
                    disabled={submitting}
                    onClick={() => handleVerify('NOK')}
                    data-testid="sandbox-pay-cancel-btn"
                  >
                    انصراف از پرداخت
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3 pt-2">
                {businessSlug && (
                  <a
                    href={`/${businessSlug}`}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white transition hover:bg-primary/90"
                  >
                    بازگشت به صفحهٔ کسب‌وکار
                  </a>
                )}
                <a
                  href="/dashboard"
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  پنل کاربری
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}

export default function SandboxPaymentPage({
  params,
}: Readonly<{ params: { authority: string } }>) {
  const authority = decodeURIComponent(params.authority || '')

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900" data-testid="payment-checkout-page">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>
          <span className="text-xs font-medium text-slate-500">درگاه پرداخت امن شاپرکی</span>
        </div>
      </header>

      <Suspense
        fallback={
          <div className="mx-auto max-w-xl px-4 py-10">
            <div className="surface p-8 text-center text-sm text-slate-500">
              در حال آماده‌سازی درگاه...
            </div>
          </div>
        }
      >
        <SandboxPaymentContent authority={authority} />
      </Suspense>
    </div>
  )
}
