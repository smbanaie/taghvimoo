// src/app/dashboard/bookings/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getSessionFromCookie } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'

type Booking = {
  id: string
  eventTitle: string
  attendeeName: string
  attendeePhone: string
  jalaliDate: string
  startTime: string
  endTime: string
  status: string
}

export default function MyBookingsPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([
    {
      id: '1',
      eventTitle: 'مشاوره',
      attendeeName: 'احمد احمدی',
      attendeePhone: '۰۹۱۲۳۴۵۶۷۸۹',
      jalaliDate: '۱۴۰۵/۰۸/۰۶',
      startTime: '۱۰:۰۰',
      endTime: '۱۰:۳۰',
      status: 'confirmed',
    },
    {
      id: '2',
      eventTitle: 'پیگیری',
      attendeeName: 'سارا محمدی',
      attendeePhone: '۰۹۱۲۳۴۵۶۷۸۸',
      jalaliDate: '۱۴۰۵/۰۸/۰۷',
      startTime: '۱۴:۰۰',
      endTime: '۱۴:۱۵',
      status: 'cancelled',
    },
  ])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const s = getSessionFromCookie()
    setSession(s)
    setLoading(false)
  }, [])

  if (loading || !session) return null

  const handleCancel = (id: string) => {
    if (!window.confirm('آیا از لغو این نوبت مطمئن هستید؟')) return
    setBookings(bookings.map((b) => b.id === id ? { ...b, status: 'cancelled' } : b))
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">نوبت‌های من</h1>
        <p className="text-gray-600">تاریچه نوبت‌های رزرو شده.</p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <table className="w-full text-left text-right">
          <thead>
            <tr className="bg-gray-50 text-gray-600 text-sm">
              <th className="px-6 py-3">رویداد</th>
              <th className="px-6 py-3">متقاضی</th>
              <th className="px-6 py-3">تلفن</th>
              <th className="px-6 py-3">تاریخ</th>
              <th className="px-6 py-3">زمان</th>
              <th className="px-6 py-3">وضعیت</th>
              <th className="px-6 py-3 text-center">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {bookings.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-6 py-8 text-center text-gray-500">
                  هیچ نوبتی یافت نشد.
                </td>
              </tr>
            ) : (
              bookings.map((b) => (
                <tr key={b.id} className="border-b border-gray-100">
                  <td className="px-6 py-4">{b.eventTitle}</td>
                  <td className="px-6 py-4">{b.attendeeName}</td>
                  <td className="px-6 py-4">{b.attendeePhone}</td>
                  <td className="px-6 py-4">{b.jalaliDate}</td>
                  <td className="px-6 py-4">{b.startTime}</td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium ${
                        b.status === 'confirmed'
                          ? 'bg-green-50 text-green-700'
                          : b.status === 'cancelled'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-gray-50 text-gray-700'
                      }`}
                    >
                      {b.status === 'confirmed' ? 'تأیید شده' : b.status === 'cancelled' ? 'لغو شده' : b.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    {b.status === 'confirmed' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCancel(b.id)}
                      >
                        لغو
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
