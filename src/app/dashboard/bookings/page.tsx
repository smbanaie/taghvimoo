// src/app/dashboard/bookings/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { getSessionFromCookie } from '@/lib/auth/session-client'
import { toPersianDigits } from '@/lib/jalali/adapter'
import type { SessionUser } from '@/lib/auth/session'

type Booking = {
  id: string
  eventTitle: string
  attendeeName: string
  attendeePhone: string
  jalaliDate: string
  timeLabel: string
  startTime: string
  endTime: string
  status: string
}

export default function MyBookingsPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const loadBookings = useCallback(async () => {
    try {
      const res = await fetch('/api/bookings')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'خطا در دریافت نوبت‌ها.')
      setBookings(Array.isArray(data.bookings) ? data.bookings : [])
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const s = getSessionFromCookie()
    setSession(s)
    if (!s) {
      setLoading(false)
      return
    }
    loadBookings()
  }, [loadBookings])

  if (loading || !session) return null

  const handleCancel = async (id: string) => {
    if (!window.confirm('آیا از لغو این نوبت مطمئن هستید؟')) return

    setCancellingId(id)
    setError(null)

    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled' }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در لغو نوبت.')
        return
      }

      setBookings((current) =>
        current.map((b) => (b.id === id ? { ...b, status: 'cancelled' } : b)),
      )
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">رزروها</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">نوبت‌های من</h1>
        <p className="mt-1 text-sm text-slate-500">تاریخچه نوبت‌های رزرو شده.</p>
      </div>

      {error && (
        <div
          data-testid="bookings-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      <div className="table-shell overflow-x-auto">
        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">رویداد</th>
              <th className="px-5 py-3 text-right font-medium">متقاضی</th>
              <th className="px-5 py-3 text-right font-medium">تلفن</th>
              <th className="px-5 py-3 text-right font-medium">تاریخ</th>
              <th className="px-5 py-3 text-right font-medium">زمان</th>
              <th className="px-5 py-3 text-right font-medium">وضعیت</th>
              <th className="px-5 py-3 text-center font-medium">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {bookings.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-14 text-center text-sm text-slate-500">
                  هیچ نوبتی یافت نشد.
                </td>
              </tr>
            ) : (
              bookings.map((b) => (
                <tr key={b.id} className="table-row">
                  <td className="px-5 py-4 font-medium text-slate-900">{b.eventTitle}</td>
                  <td className="px-5 py-4 text-slate-700">{b.attendeeName}</td>
                  <td className="px-5 py-4 text-slate-500" dir="ltr">
                    {b.attendeePhone}
                  </td>
                  <td className="px-5 py-4 text-slate-600">{toPersianDigits(b.jalaliDate)}</td>
                  <td className="px-5 py-4 text-slate-600">{toPersianDigits(b.timeLabel)}</td>
                  <td className="px-5 py-4">
                    <span
                      className={`status-pill ${
                        b.status === 'confirmed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : b.status === 'cancelled'
                            ? 'bg-red-50 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {b.status === 'confirmed'
                        ? 'تأیید شده'
                        : b.status === 'cancelled'
                          ? 'لغو شده'
                          : b.status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-center">
                    {b.status === 'confirmed' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={cancellingId === b.id}
                        onClick={() => handleCancel(b.id)}
                      >
                        {cancellingId === b.id ? 'در حال لغو...' : 'لغو'}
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
