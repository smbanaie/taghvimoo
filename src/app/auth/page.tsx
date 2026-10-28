'use client'

import { useState, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { normalizeDigits } from '@/lib/jalali/adapter'

export default function PhoneLoginPage() {
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)
  const [loading, setLoading] = useState(false)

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
        body: JSON.stringify({ phoneNumber: normalized, code }),
      })
      const data = await res.json()

      if (!res.ok) {
        setMessage({ text: data.error || 'کد تایید نامعتبر است.', type: 'error' })
        return
      }

      setMessage({ text: data.message, type: 'success' })
      // Redirect to dashboard after successful login
      setTimeout(() => {
        window.location.href = '/dashboard'
      }, 1000)
    } catch {
      setMessage({ text: 'خطا در برقراری اتصال به سرور.', type: 'error' })
    } finally {
      setLoading(false)
    }
  }, [phone, code])

  return (
    <div className="max-w-md mx-auto p-6 text-right" data-testid="auth-page">
      <h1 className="text-2xl font-bold mb-6" data-testid="auth-title">
        {step === 'phone' ? 'ورstieg با شماره همراه' : 'تایید کد'}
      </h1>

      {message && (
        <div
          data-testid="auth-message"
          className={`p-3 rounded mb-4 ${
            message.type === 'success'
              ? 'bg-green-100 text-green-800 border border-green-200'
              : 'bg-red-100 text-red-800 border border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={step === 'phone' ? handleSendOtp : handleVerifyOtp}>
        {step === 'phone' ? (
          <>
            <label className="block text-sm font-medium mb-2" data-testid="phone-label">
              شماره همراه
            </label>
            <input
              type="tel"
              data-testid="phone-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="۰۹۱۲۳۴۵۶۷۸۹"
              className="w-full px-3 py-2 border rounded-md mb-4"
              maxLength="13"
              disabled={loading}
            />
            <Button type="submit" data-testid="send-otp-btn" className="w-full" disabled={loading}>
              {loading ? 'در حال ارسال...' : 'ارسال کد تایید'}
            </Button>
          </>
        ) : (
          <>
            <label className="block text-sm font-medium mb-2" data-testid="otp-label">
              کد تایید ۶ رقمی
            </label>
            <input
              type="text"
              data-testid="otp-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="۱۲۳۴۵۶"
              maxLength="6"
              className="w-full px-3 py-2 border rounded-md mb-4"
              disabled={loading}
            />
            <Button type="submit" data-testid="verify-otp-btn" className="w-full" disabled={loading}>
              {loading ? 'در حال تایید...' : 'تایید و ورود'}
            </Button>
            <p className="text-sm text-muted-foreground mt-3 text-center" data-testid="otp-help">
              کد ۶ رقمی از طریق پیامک ارسال شده است.
            </p>
          </>
        )}
      </form>
    </div>
  )
}
