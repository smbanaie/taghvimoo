// src/app/dashboard/profile/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'

export default function ProfilePage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [form, setForm] = useState({
    name: '',
    phoneNumber: '',
    timezone: 'Asia/Tehran',
    locale: 'fa',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null)

  useEffect(() => {
    let active = true
    fetchCurrentSession().then(async (s) => {
      if (!active) return
      if (!s) {
        setLoading(false)
        return
      }
      setSession(s)
      try {
        const res = await fetch('/api/v1/profile', { credentials: 'include' })
        const data = await res.json()
        const u = data?.user ?? s
        if (active) {
          setForm({
            name: u.name ?? '',
            phoneNumber: u.phoneNumber ?? s.phoneNumber,
            timezone: u.timezone ?? 'Asia/Tehran',
            locale: u.locale ?? 'fa',
          })
        }
      } catch {
        if (active) {
          setForm({
            name: s.name ?? '',
            phoneNumber: s.phoneNumber,
            timezone: s.timezone ?? 'Asia/Tehran',
            locale: s.locale ?? 'fa',
          })
        }
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => {
      active = false
    }
  }, [])

  if (loading || !session) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage(null)

    try {
      const res = await fetch('/api/v1/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: form.name,
          timezone: form.timezone,
          locale: form.locale,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        setMessage({ text: data.error || 'خطا در ذخیره پروفایل.', type: 'error' })
        return
      }

      setSession(data.user)
      setMessage({ text: data.message || 'پروفایل با موفقیت ذخیره شد.', type: 'success' })
    } catch {
      setMessage({ text: 'خطا در برقراری اتصال به سرور.', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="eyebrow">حساب کاربری</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">پروفایل</h1>
        <p className="mt-1 text-sm text-slate-500">اطلاعات شخصی و تنظیمات حساب کاربری.</p>
      </div>

      <div className="surface p-5 sm:p-6">
        <form onSubmit={handleSave} className="space-y-5">
          <div>
            <label className="field-label">نام و نام خانوادگی</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="احمد احمدی"
              className="field"
              disabled={saving}
            />
          </div>
          <div>
            <label className="field-label">شماره همراه</label>
            <input
              type="tel"
              value={form.phoneNumber}
              readOnly
              disabled
              placeholder="۰۹۱۲۳۴۵۶۷۸۹"
              className="field text-right"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="field-label">منطقه زمانی</label>
              <select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="field"
                disabled={saving}
              >
                <option value="Asia/Tehran">تهران (Asia/Tehran)</option>
                <option value="Asia/Dubai">دبی (Asia/Dubai)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div>
              <label className="field-label">زبان</label>
              <select
                value={form.locale}
                onChange={(e) => setForm({ ...form, locale: e.target.value })}
                className="field"
                disabled={saving}
              >
                <option value="fa">فارسی</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end border-t border-slate-100 pt-5">
            <Button type="submit" disabled={saving}>
              {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
            </Button>
          </div>
        </form>
      </div>

      {message && (
        <div
          data-testid="profile-message"
          className={`rounded-xl border p-3 text-sm ${
            message.type === 'success'
              ? 'border-green-200 bg-green-100 text-green-800'
              : 'border-red-200 bg-red-100 text-red-800'
          }`}
        >
          {message.text}
        </div>
      )}
    </div>
  )
}
