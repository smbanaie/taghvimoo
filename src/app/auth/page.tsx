'use client'

import { useState, useCallback, useEffect, useMemo } from 'react'
import { KeyRound, LogIn, ShieldCheck, Store, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { normalizeDigits } from '@/lib/jalali/adapter'

interface PublicTestAccount {
  id: string
  username: string
  phoneNumber: string
  displayPhone: string
  name: string
  category: 'ADMIN' | 'BUSINESS' | 'CUSTOMER'
  roleBadge: 'ادمین کل' | 'کسب‌وکار' | 'کاربر'
  roleLabel: string
  businessName: string | null
  businessSlug: string | null
  defaultRedirect: string
  password: string
}

type CategoryFilter = 'ALL' | 'ADMIN' | 'BUSINESS' | 'CUSTOMER'

export default function PhoneLoginPage() {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [referralCode, setReferralCode] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const [loading, setLoading] = useState(false)

  // Test-mode password login (OTP bypassed)
  const [testAccountsEnabled, setTestAccountsEnabled] = useState(false)
  const [testAccounts, setTestAccounts] = useState<PublicTestAccount[]>([])
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [passwordMessage, setPasswordMessage] = useState<{
    text: string
    type: 'success' | 'error'
  } | null>(null)
  const [passwordLoading, setPasswordLoading] = useState(false)
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null)

  const [explicitNextPath, setExplicitNextPath] = useState<string | null>(null)
  const [nextPath, setNextPath] = useState('/dashboard')

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search)
      const refParam = sp.get('ref')
      if (refParam) setReferralCode(refParam.trim().toUpperCase())
      const nextParam = sp.get('next')
      if (nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')) {
        setExplicitNextPath(nextParam)
        setNextPath(nextParam)
      }
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/auth/test-accounts', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return
        if (data.enabled && Array.isArray(data.accounts)) {
          setTestAccountsEnabled(true)
          setTestAccounts(data.accounts)
        }
      })
      .catch(() => {
        // Ignore in production / offline error
      })
    return () => {
      active = false
    }
  }, [])

  const filteredAccounts = useMemo(() => {
    if (categoryFilter === 'ALL') return testAccounts
    return testAccounts.filter((acc) => acc.category === categoryFilter)
  }, [testAccounts, categoryFilter])

  const submitPasswordLogin = useCallback(
    async (loginIdentifier: string, loginPassword: string, overrideRedirect?: string) => {
      setPasswordLoading(true)
      setPasswordMessage(null)

      try {
        const res = await fetch('/api/auth/password-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            identifier: loginIdentifier,
            password: loginPassword,
          }),
        })
        const data = await res.json()

        if (!res.ok) {
          setPasswordMessage({
            text: data.error || 'نام کاربری یا رمز عبور نادرست است.',
            type: 'error',
          })
          return
        }

        setPasswordMessage({
          text: data.message || 'ورود بدون OTP با موفقیت انجام شد.',
          type: 'success',
        })

        const target =
          explicitNextPath ?? overrideRedirect ?? data.redirectTo ?? '/dashboard'
        window.location.href = target
      } catch {
        setPasswordMessage({
          text: 'خطا در برقراری اتصال به سرور.',
          type: 'error',
        })
      } finally {
        setPasswordLoading(false)
        setActiveAccountId(null)
      }
    },
    [explicitNextPath],
  )

  const handlePasswordFormSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      await submitPasswordLogin(identifier, password)
    },
    [identifier, password, submitPasswordLogin],
  )

  const handleQuickAccountClick = useCallback(
    async (acc: PublicTestAccount) => {
      setIdentifier(acc.username)
      setPassword(acc.password)
      setActiveAccountId(acc.id)
      await submitPasswordLogin(acc.username, acc.password, acc.defaultRedirect)
    },
    [submitPasswordLogin],
  )

  const handleSendOtp = useCallback(
    async (e: React.FormEvent) => {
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
    },
    [phone],
  )

  const handleVerifyOtp = useCallback(
    async (e: React.FormEvent) => {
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
        setTimeout(() => {
          window.location.href = nextPath
        }, 1000)
      } catch {
        setMessage({ text: 'خطا در برقراری اتصال به سرور.', type: 'error' })
      } finally {
        setLoading(false)
      }
    },
    [phone, code, referralCode, nextPath],
  )

  return (
    <div className="relative flex min-h-screen flex-col bg-[#FAFAF8]" data-testid="auth-page">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_70%_at_50%_0%,rgba(37,99,235,0.12),transparent_75%)]" />

      <header className="relative mx-auto flex h-20 w-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <a href="/" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
            ت
          </span>
          <span className="text-base font-bold text-slate-900">
            time-table<span className="text-primary">.ir</span>
          </span>
        </a>
        <a
          className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600 hover:text-slate-900"
          href="/"
        >
          بازگشت به خانه
        </a>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 items-start justify-center px-4 py-8 sm:px-6 lg:items-center">
        <div
          className={`grid w-full gap-6 ${
            testAccountsEnabled ? 'lg:grid-cols-12' : 'max-w-md grid-cols-1'
          }`}
        >
          {testAccountsEnabled && (
            <section
              className="surface p-6 sm:p-8 lg:col-span-7"
              data-testid="test-login-panel"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold text-primary">
                    حالت تست فعال · بدون نیاز به کد پیامکی (OTP)
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    ورود سریع با حساب‌های تست و رمز عبور
                  </h2>
                  <p className="mt-1 text-xs leading-6 text-slate-500">
                    بخش OTP برای تست غیرفعال شده است. روی هر حساب کاربری در لیست زیر کلیک کنید
                    تا بلافاصله وارد پنل مربوطه شوید، یا نام کاربری و رمز عبور را وارد نمایید.
                  </p>
                </div>
              </div>

              {passwordMessage && (
                <div
                  data-testid="password-login-message"
                  className={`mt-4 rounded-xl border p-3 text-sm ${
                    passwordMessage.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-100 text-red-800'
                  }`}
                >
                  {passwordMessage.text}
                </div>
              )}

              {/* Direct username/phone + password login form (no OTP) */}
              <form
                onSubmit={handlePasswordFormSubmit}
                className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              >
                <div>
                  <label className="field-label" htmlFor="test-identifier-input">
                    نام کاربری یا شماره همراه
                  </label>
                  <input
                    id="test-identifier-input"
                    type="text"
                    data-testid="password-identifier-input"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="admin / salon / ۰۹۱۲..."
                    dir="ltr"
                    className="field text-left font-mono text-xs sm:text-sm"
                    disabled={passwordLoading}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="test-password-input">
                    رمز عبور
                  </label>
                  <input
                    id="test-password-input"
                    type="password"
                    data-testid="password-secret-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Admin@1405"
                    dir="ltr"
                    className="field text-left font-mono text-xs sm:text-sm"
                    disabled={passwordLoading}
                  />
                </div>
                <Button
                  type="submit"
                  data-testid="password-login-submit"
                  className="h-11 whitespace-nowrap px-5"
                  disabled={passwordLoading || !identifier.trim() || !password}
                >
                  <KeyRound className="ml-1.5 h-4 w-4" aria-hidden />
                  {passwordLoading ? 'در حال ورود...' : 'ورود بدون OTP'}
                </Button>
              </form>

              {/* Category filter tabs + Scrollable test user list */}
              <div className="mt-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">
                    لیست کاربران تست (با کلیک روی هر ردیف وارد شوید)
                  </p>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                    {(
                      [
                        { id: 'ALL', label: 'همه' },
                        { id: 'ADMIN', label: 'ادمین کل' },
                        { id: 'BUSINESS', label: 'کسب‌وکارها' },
                        { id: 'CUSTOMER', label: 'کاربران' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setCategoryFilter(tab.id)}
                        data-testid={`test-filter-${tab.id.toLowerCase()}`}
                        className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          categoryFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  data-testid="test-accounts-scroll-list"
                  className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white"
                >
                  {filteredAccounts.map((acc) => {
                    const isBusy = passwordLoading && activeAccountId === acc.id
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        disabled={passwordLoading}
                        onClick={() => handleQuickAccountClick(acc)}
                        data-testid={`test-account-${acc.username}`}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
                              acc.category === 'ADMIN'
                                ? 'bg-slate-900 text-white'
                                : acc.category === 'BUSINESS'
                                  ? 'bg-primary/10 text-primary'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {acc.category === 'ADMIN' ? (
                              <ShieldCheck className="h-4 w-4" aria-hidden />
                            ) : acc.category === 'BUSINESS' ? (
                              <Store className="h-4 w-4" aria-hidden />
                            ) : (
                              <User className="h-4 w-4" aria-hidden />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                              <span>{acc.name}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  acc.category === 'ADMIN'
                                    ? 'text-slate-800'
                                    : acc.category === 'BUSINESS'
                                      ? 'text-primary'
                                      : 'text-emerald-700'
                                }`}
                              >
                                {acc.roleBadge}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500">
                              {acc.businessName ? `${acc.businessName} · ` : ''}
                              {acc.roleLabel}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                              <span>
                                نام کاربری:{' '}
                                <code className="font-mono font-semibold text-slate-800">
                                  {acc.username}
                                </code>
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                /
                              </span>
                              <span>{acc.displayPhone}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span>
                                رمز:{' '}
                                <code
                                  dir="ltr"
                                  className="font-mono font-semibold text-slate-800"
                                >
                                  {acc.password}
                                </code>
                              </span>
                            </div>
                          </div>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                          <LogIn className="h-3.5 w-3.5 text-primary" aria-hidden />
                          {isBusy ? 'در حال ورود...' : 'ورود'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Standard Phone/OTP Card (kept cleanly for SMS verification / automated suite) */}
          <section
            className={`surface p-7 sm:p-8 ${testAccountsEnabled ? 'lg:col-span-5' : ''}`}
            data-testid="otp-login-panel"
          >
            <h1 className="text-2xl font-bold text-slate-900" data-testid="auth-title">
              {step === 'phone' ? 'ورود با شماره همراه' : 'تایید کد'}
            </h1>
            <p className="mt-2 text-sm leading-7 text-slate-500">
              {step === 'phone'
                ? testAccountsEnabled
                  ? 'در محیط تست بخش OTP اختیاری است؛ برای ورود بدون پیامک از لیست کاربران تست استفاده کنید.'
                  : 'شماره همراه خود را وارد کنید تا کد تایید پیامک شود.'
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

            <p className="mt-6 text-center text-xs text-slate-400">
              با ورود، شرایط استفاده و حریم خصوصی time-table.ir را می‌پذیرید.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
