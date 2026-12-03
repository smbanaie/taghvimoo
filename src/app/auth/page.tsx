'use client'

import { useState, useCallback, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { normalizeDigits } from '@/lib/jalali/adapter'

export default function PhoneLoginPage() {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [referralCode, setReferralCode] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const [loading, setLoading] = useState(false)

  const [nextPath, setNextPath] = useState('/dashboard')

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      const refParam = sp.get('ref')
      if (refParam) setReferralCode(refParam.trim().toUpperCase())
      const nextParam = sp.get('next')
      if (nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')) {
        setNextPath(nextParam)
      }
    } catch {
      // ignore
    }
  }, [])

  const handleSendOtp = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage(null)

    try {
      const normalized = normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '')
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: normalized }),
      })
      const data = await res.json()

      if (!res.ok) {
        setMessage({ text: data.error || 'خطا در ارسال کد.', type: 'error' })
        return
      }

      setMessage({ text: data.message || 'کد تایید ارسال شد.', type: 'success' })
      setStep('otp')
    } catch {
      setMessage({ text: 'خطا در برقراری اتصال به سرور.', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [phone])

  const handleVerifyOtp = useCallback(async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setMessage(null)

    try {
      const normalized = normalizeDigits(phone).replace(/^0/, '+98 ').replace(/\s/g, '')
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: normalized,
          code,
          ...(referralCode ? { referralCode } : {}),
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        setMessage({ text: data.error || 'کد تایید نامعتبر است.', type: 'error' })
        return
      }

      setMessage({ text: data.message, type: 'success' })
      // Redirect to target destination (default /dashboard) after successful login
      setTimeout(() => {
        window.location.href = nextPath
      }, 1000)
    } catch {
      setMessage({ text: 'خطا در برقراری اتصال به سرور.', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [phone, code, referralCode, nextPath])

  return (
    <div className="relative flex min-h-screen flex-col bg-[#FAFAF8]" data-testid="auth-page">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_70%_at_50%_0%,rgba(37,99,235,0.14),transparent_75%)]" />

      <header className="relative mx-auto flex h-20 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
            ت
          </span>
          <span className="text-base font-bold text-slate-900">
            time-table<span className="text-primary">.ir</span>
          </span>
        </a>
        <a className="text-sm font-medium text-slate-600 hover:text-slate-900" href="/">
          بازگشت به خانه
        </a>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="surface p-7 sm:p-8">
            <h1 className="text-2xl font-bold text-slate-900" data-testid="auth-title">
              {step === 'phone' ? 'ورود با شماره همراه' : 'تایید کد'}
            </h1>
            <p className="mt-2 text-sm leading-7 text-slate-500">
              {step === 'phone'
                ? 'شماره همراه خود را وارد کنید تا کد تایید پیامک شود.'
                : 'کد شش‌رقمی پیامک‌شده را وارد کنید.'}
            </p>

            {message && (
              <div
                data-testid="auth-message"
                className={`mt-5 rounded-xl border p-3 text-sm ${
                  message.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-100 text-red-800'
                }`}
              >
                {message.text}
              </div>
            )}

            <form
              onSubmit={step === 'phone' ? handleSendOtp : handleVerifyOtp}
              className="mt-6 space-y-5"
            >
              {step === 'phone' ? (
                <>
                  <div>
                    <label className="field-label" data-testid="phone-label">
                      شماره همراه
                    </label>
                    <input
                      type="tel"
                      data-testid="phone-input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                      className="field text-center tracking-[0.15em]"
                      maxLength={13}
                      disabled={loading}
                    />
                  </div>
                  <Button
                    type="submit"
                    data-testid="send-otp-btn"
                    className="w-full"
                    size="lg"
                    disabled={loading}
                  >
                    {loading ? 'در حال ارسال...' : 'ارسال کد تایید'}
                  </Button>
                </>
              ) : (
                <>
                  <div>
                    <label className="field-label" data-testid="otp-label">
                      کد تایید ۶ رقمی
                    </label>
                    <input
                      type="text"
                      data-testid="otp-input"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="۱۲۳۴۵۶"
                      maxLength={6}
                      className="field text-center text-lg tracking-[0.5em]"
                      disabled={loading}
                    />
                  </div>
                  <Button
                    type="submit"
                    data-testid="verify-otp-btn"
                    className="w-full"
                    size="lg"
                    disabled={loading}
                  >
                    {loading ? 'در حال تایید...' : 'تایید و ورود'}
                  </Button>
                  <p
                    className="text-center text-xs leading-6 text-slate-500"
                    data-testid="otp-help"
                  >
                    کد ۶ رقمی از طریق پیامک ارسال شده است.
                  </p>
                </>
              )}
            </form>
          </div>

          <p className="mt-6 text-center text-xs text-slate-400">
            با ورود، شرایط استفاده و حریم خصوصی time-table.ir را می‌پذیرید.
          </p>
        </div>
      </main>
    </div>
  )
}
