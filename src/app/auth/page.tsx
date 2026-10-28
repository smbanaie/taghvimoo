'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { normalizeDigits } from '@/lib/jalali/adapter'

export default function PhoneLoginPage() {
  const [phone, setPhone] = useState('')
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const normalized = normalizeDigits(phone).replace(/^0/, '+98 ')
    if (!/^\+98\s?9\d{9}$/.test(normalized)) {
      setMessage({ text: 'شماره همراه معتبر نیست.', type: 'error' })
      return
    }
    setMessage({ text: 'کد تایید ارسال شد.', type: 'success' })
    setStep('otp')
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage({ text: 'ورstieg با موفقیت انجام شد.', type: 'success' })
  }

  return (
    <div className="max-w-md mx-auto p-6 text-right" data-testid="auth-page">
      <h1 className="text-2xl font-bold mb-6" data-testid="auth-title">
        {step === 'phone' ? 'ورstieg با شماره همراه' : 'تایید کد'}
      </h1>

      {message && (
        <div
          data-testid="auth-message"
          className={`p-3 rounded mb-4 ${
            message.type === 'success' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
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
              maxLength="11"
            />
            <Button type="submit" data-testid="send-otp-btn" className="w-full">
              ارسال کد تایید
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
              placeholder="۱۲۳۴۵۶"
              maxLength="6"
              className="w-full px-3 py-2 border rounded-md mb-4"
            />
            <Button type="submit" data-testid="verify-otp-btn" className="w-full">
              تایید و ورود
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
