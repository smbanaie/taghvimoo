// src/app/dashboard/profile/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getSessionFromCookie } from '@/lib/auth/session-client'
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
    const s = getSessionFromCookie()
    if (s) {
      setSession(s)
      setForm({
        name: s.name ?? '',
        phoneNumber: s.phoneNumber,
        timezone: s.timezone ?? 'Asia/Tehran',
        locale: s.locale ?? 'fa',
      })
    }
    setLoading(false)
  }, [])

  if (loading || !session) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    try {
      // Simulate API save
      await new Promise((r) => setTimeout(r, 800))
      setSession({ ...session, ...form })
      setMessage({ text: 'پروفایل با موفقیت ذخیره شد.', type: 'success' })
    } catch {
      setMessage({ text: 'خطا در ذخیره پروفایل.', type: 'error' })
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
            />
          </div>
          <div>
            <label className="field-label">شماره همراه</label>
            <input
              type="tel"
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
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
          className={`rounded-xl border p-3 text-sm ${
            message.type === 'success'
              ? 'bg-green-100 text-green-800 border-green-200'
              : 'bg-red-100 text-red-800 border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}
    </div>
  )
}
