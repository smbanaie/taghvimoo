// src/app/dashboard/event-types/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getSessionFromCookie } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'

type EventType = {
  id: string
  title: string
  titleFa?: string
  description?: string
  duration: number // minutes
  isActive: boolean
  bookingMinLead: number
}

export default function EventTypesPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [eventTypes, setEventTypes] = useState<EventType[]>([
    { id: '1', title: 'مشاوره', titleFa: 'مشاوره', description: 'جلسه مشاوره ۳۰ دقیقه‌ای', duration: 30, isActive: true, bookingMinLead: 60 },
    { id: '2', title: 'پیگیری', titleFa: 'پیگیری', description: 'جلسه پیگیری ۱۵ دقیقه‌ای', duration: 15, isActive: true, bookingMinLead: 30 },
  ])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState({
    title: '',
    titleFa: '',
    description: '',
    duration: 30,
    bookingMinLead: 60,
  })
  const [showForm, setShowForm] = useState(false)

  useEffect(() => {
    const s = getSessionFromCookie()
    setSession(s)
    setLoading(false)
  }, [])

  if (loading || !session) return null

  const handleAdd = () => {
    setForm({ title: '', titleFa: '', description: '', duration: 30, bookingMinLead: 60 })
    setEditingId(null)
    setShowForm(true)
  }

  const handleEdit = (et: EventType) => {
    setForm({ title: et.title, titleFa: et.titleFa || '', description: et.description || '', duration: et.duration, bookingMinLead: et.bookingMinLead })
    setEditingId(et.id)
    setShowForm(true)
  }

  const handleDelete = (id: string) => {
    if (!window.confirm('آیا از حذف این نوع رویداد مطمئن هستید؟')) return
    setEventTypes(eventTypes.filter((et) => et.id !== id))
  }

  const handleSave = () => {
    if (!form.title) return
    if (editingId) {
      setEventTypes(eventTypes.map((et) => et.id === editingId ? { ...et, ...form } : et))
    } else {
      setEventTypes([...eventTypes, { ...form, id: crypto.randomUUID(), isActive: true }])
    }
    setShowForm(false)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">خدمات</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">انواع رویداد</h1>
          <p className="mt-1 text-sm text-slate-500">انواع خدمات را که ارائه می‌دهید تعریف کنید.</p>
        </div>
        <Button onClick={handleAdd}>افزودن نوع رویداد</Button>
      </div>

      {showForm && (
        <div className="surface p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">{editingId ? 'ویرایش رویداد' : 'افزودن نوع رویداد جدید'}</h2>
          <form onSubmit={(e) => { e.preventDefault(); handleSave() }} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label">عنوان</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="field"
                />
              </div>
              <div>
                <label className="field-label">عنوان فارسی</label>
                <input
                  value={form.titleFa}
                  onChange={(e) => setForm({ ...form, titleFa: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="field"
                />
              </div>
            </div>
            <div>
              <label className="field-label">توضیحات</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
                className="field h-auto py-2.5"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label">مدت (دقیقه)</label>
                <input
                  type="number"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: parseInt(e.target.value) || 30 })}
                  className="field"
                />
              </div>
              <div>
                <label className="field-label">حداقل زمان قبل از رزرو (دقیقه)</label>
                <input
                  type="number"
                  value={form.bookingMinLead}
                  onChange={(e) => setForm({ ...form, bookingMinLead: parseInt(e.target.value) || 60 })}
                  className="field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                انصراف
              </Button>
              <Button type="submit">ذخیره</Button>
            </div>
          </form>
        </div>
      )}

      <div className="table-shell overflow-x-auto">
        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">عنوان</th>
              <th className="px-5 py-3 text-right font-medium">مدت</th>
              <th className="px-5 py-3 text-right font-medium">حداقل پیش‌بینی</th>
              <th className="px-5 py-3 text-right font-medium">وضعیت</th>
              <th className="px-5 py-3 text-center font-medium">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {eventTypes.map((et) => (
              <tr key={et.id} className="table-row">
                <td className="px-5 py-4 font-medium text-slate-900">{et.titleFa || et.title}</td>
                <td className="px-5 py-4 text-slate-600">{et.duration} دقیقه</td>
                <td className="px-5 py-4 text-slate-600">{et.bookingMinLead} دقیقه</td>
                <td className="px-5 py-4">
                  <span className={`status-pill ${et.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                    {et.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                </td>
                <td className="px-5 py-4 text-center">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleEdit(et)}
                    className="ml-2"
                  >
                    ویرایش
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDelete(et.id)}
                  >
                    حذف
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
