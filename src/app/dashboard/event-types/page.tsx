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
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">انواع رویداد</h1>
          <p className="text-gray-600">انواع خدمات را که ارائه می‌دهید تعریف کنید.</p>
        </div>
        <Button onClick={handleAdd}>
          افزودن نوع رویداد
        </Button>
      </div>

      {showForm && (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
          <h2 className="text-lg font-semibold mb-4">{editingId ? 'ویرایش رویداد' : 'افزودن نوع رویداد جدید'}</h2>
          <form onSubmit={(e) => { e.preventDefault(); handleSave() }} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">عنوان</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">عنوان فارسی</label>
                <input
                  value={form.titleFa}
                  onChange={(e) => setForm({ ...form, titleFa: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">توضیحات</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
                className="w-full px-3 py-2 border rounded-md"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">مدت (دقیقه)</label>
                <input
                  type="number"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: parseInt(e.target.value) || 30 })}
                  className="w-full px-3 py-2 border rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">حداقل زمان قبل از رزرو (دقیقه)</label>
                <input
                  type="number"
                  value={form.bookingMinLead}
                  onChange={(e) => setForm({ ...form, bookingMinLead: parseInt(e.target.value) || 60 })}
                  className="w-full px-3 py-2 border rounded-md"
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

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <table className="w-full text-left text-right">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm">
              <th className="px-6 py-3">عنوان</th>
              <th className="px-6 py-3">مدت</th>
              <th className="px-6 py-3">حداقل پیش‌イズвестие</th>
              <th className="px-6 py-3">وضعیت</th>
              <th className="px-6 py-3 text-center">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {eventTypes.map((et) => (
              <tr key={et.id} className="border-b border-gray-100">
                <td className="px-6 py-4">{et.titleFa || et.title}</td>
                <td className="px-6 py-4">{et.duration} دقیقه</td>
                <td className="px-6 py-4">{et.bookingMinLead} دقیقه</td>
                <td className="px-6 py-4">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium ${et.isActive ? 'bg-green-50 text-green-700' : 'bg-gray-50 text-gray-700'}`}>
                    {et.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                </td>
                <td className="px-6 py-4 text-center">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleEdit(et)}
                    className="mr-2"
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
