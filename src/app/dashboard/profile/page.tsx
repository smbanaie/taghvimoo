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
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">پروفایل</h1>
        <p className="text-gray-600">اطلاعات شخصی و تنظیمات حساب کاربری.</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
        <form onSubmit={handleSave} className="space-y-5">
          <div>
            <label className="block text-sm font-medium mb-1">نام و نام خانوادگی</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="احمد احمدی"
              className="w-full px-3 py-2 border rounded-md"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">شماره همراه</label>
            <input
              type="tel"
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
              placeholder="۰۹۱۲۳۴۵۶۷۸۹"
              className="w-full px-3 py-2 border rounded-md"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">منطقه زمانی</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full px-3 py-2 border rounded-md"
            >
              <option value="Asia/Tehran">تهران (Asia/Tehran)</option>
              <option value="Asia/Dubai">دبی (Asia/Dubai)</option>
              <option value="UTC">UTC</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">زبان</label>
            <select
              value={form.locale}
              onChange={(e) => setForm({ ...form, locale: e.target.value })}
              className="w-full px-3 py-2 border rounded-md"
            >
              <option value="fa">فارسی</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات'}
            </Button>
          </div>
        </form>
      </div>

      {message && (
        <div
          className={`p-3 rounded mb-4 ${
            message.type === 'success'
              ? 'bg-green-100 text-green-800 border border-green-200'
              : 'bg-red-100 text-red-800 border border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}
    </div>
  )
}
