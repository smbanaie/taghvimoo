// src/app/dashboard/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { getSessionFromCookie } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'

export default function DashboardPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<Array<{
    id: string
    eventTitle: string
    jalaliDate: string
    startTime: string
    status: string
  }>>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const s = getSessionFromCookie()
    setSession(s)
    setLoading(false)
  }, [])

  if (loading || !session) return null

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">داشبورد</h1>
        <p className="text-gray-600">
          خوش آمدید، {session.name || session.phoneNumber}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 uppercase tracking-wider">نوبت‌های آینده</p>
          <p className="text-3xl font-bold mt-2 text-gray-900">
            {bookings.filter((b) => b.status === 'confirmed').length}
          </p>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 uppercase tracking-wider">نوبت‌های لغو شده</p>
          <p className="text-3xl font-bold mt-2 text-gray-900">
            {bookings.filter((b) => b.status === 'cancelled').length}
          </p>
        </div>
        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <p className="text-sm text-gray-500 uppercase tracking-wider">انواع رویداد فعال</p>
          <p className="text-3xl font-bold mt-2 text-gray-900">—</p>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h2 className="font-semibold text-gray-900">نوبت‌های اخیر</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-right">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm">
                <th className="px-6 py-3">رویداد</th>
                <th className="px-6 py-3">تاریخ</th>
                <th className="px-6 py-3">زمان</th>
                <th className="px-6 py-3">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {bookings.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-500">
                    هیچ نوبتی یافت نشد.
                  </td>
                </tr>
              ) : (
                bookings.map((b) => (
                  <tr key={b.id} className="border-b border-gray-100">
                    <td className="px-6 py-4">{b.eventTitle}</td>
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
                        {b.status === 'confirmed'
                          ? 'تأیید شده'
                          : b.status === 'cancelled'
                            ? 'لغو شده'
                            : b.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
