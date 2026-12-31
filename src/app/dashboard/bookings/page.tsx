// src/app/dashboard/bookings/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Check, ClipboardList, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import { toPersianDigits } from '@/lib/jalali/adapter'
import type { SessionUser } from '@/lib/auth/session'

type Booking = {
  id: string
  eventTitle: string
  staffName?: string | null
  attendeeName: string
  attendeePhone: string
  jalaliDate: string
  timeLabel: string
  startTime: string
  endTime: string
  status: string
  paymentMethod?: string
  paymentStatus?: string
  netAmountToman?: number
  rejectionReason?: string | null
  intakeAnswers?: Array<{
    fieldId: string
    key: string
    labelFa: string
    value: string | string[] | boolean | number
  }>
  rescheduleRequests?: Array<{
    id: string
    proposedStartTime: string
    proposedTimeLabel: string
    proposedJalaliDate: string
    reason: string
    status: string
  }>
}

export default function MyBookingsPage() {
  const { activeBusinessId, allBusinessesMode, loadingWorkspaces } = useWorkspace()
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelModalBooking, setCancelModalBooking] = useState<Booking | null>(null)
  const [rejectModalBooking, setRejectModalBooking] = useState<Booking | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [expandedIntakeId, setExpandedIntakeId] = useState<string | null>(null)

  const [rescheduleBooking, setRescheduleBooking] = useState<Booking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState<Date | null>(null)
  const [rescheduleTime, setRescheduleTime] = useState('10:00')
  const [rescheduling, setRescheduling] = useState(false)

  const loadBookings = useCallback(async () => {
    try {
      const url =
        !allBusinessesMode && activeBusinessId
          ? `/api/bookings?businessId=${encodeURIComponent(activeBusinessId)}`
          : '/api/bookings'
      const res = await fetch(url, { credentials: 'include' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'خطا در دریافت نوبت‌ها.')
      setBookings(Array.isArray(data.bookings) ? data.bookings : [])
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [activeBusinessId, allBusinessesMode])

  useEffect(() => {
    fetchCurrentSession().then((s) => {
      setSession(s)
      if (!s) {
        setLoading(false)
      }
    })
  }, [])

  useEffect(() => {
    if (session && !loadingWorkspaces) {
      void loadBookings()
    }
  }, [session, loadingWorkspaces, loadBookings])

  if (loading || !session) return null

  const confirmCancel = async () => {
    if (!cancelModalBooking) return
    const id = cancelModalBooking.id
    setCancellingId(id)
    setError(null)
    setMessage(null)

    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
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
      setMessage('نوبت با موفقیت لغو شد.')
      setCancelModalBooking(null)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setCancellingId(null)
    }
  }

  const handleApproveBooking = async (booking: Booking) => {
    setError(null)
    setMessage(null)
    const res = await fetch(`/api/bookings/${booking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'approve' }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در تایید نوبت.')
      return
    }
    setBookings((curr) =>
      curr.map((b) => (b.id === booking.id ? { ...b, status: 'confirmed' } : b)),
    )
    setMessage('نوبت تایید و قطعی شد.')
  }

  const submitRejectBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectModalBooking) return
    const res = await fetch(`/api/bookings/${rejectModalBooking.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'reject', rejectionReason }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در رد درخواست.')
      return
    }
    setBookings((curr) =>
      curr.map((b) =>
        b.id === rejectModalBooking.id
          ? { ...b, status: 'rejected', rejectionReason }
          : b,
      ),
    )
    setRejectModalBooking(null)
    setRejectionReason('')
    setMessage('درخواست نوبت رد شد.')
  }

  const handleRescheduleRequestDecision = async (
    reqId: string,
    decision: 'APPROVE' | 'DECLINE',
  ) => {
    setError(null)
    setMessage(null)
    const res = await fetch(`/api/v1/reschedule-requests/${reqId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ decision }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در بررسی درخواست تغییر زمان.')
      return
    }
    await loadBookings()
    setMessage(
      decision === 'APPROVE'
        ? 'درخواست تغییر زمان مشتری تایید و اعمال شد.'
        : 'درخواست تغییر زمان رد شد.',
    )
  }

  const openReschedule = (b: Booking) => {
    setRescheduleBooking(b)
    setRescheduleDate(new Date(b.startTime))
    setRescheduleTime(b.timeLabel || '10:00')
    setError(null)
    setMessage(null)
  }

  const submitReschedule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rescheduleBooking || !rescheduleDate) return
    setRescheduling(true)
    setError(null)
    setMessage(null)

    try {
      const [h, m] = rescheduleTime.split(':').map((n) => parseInt(n, 10))
      const y = rescheduleDate.getFullYear()
      const mo = rescheduleDate.getMonth()
      const d = rescheduleDate.getDate()
      const utcMs = Date.UTC(y, mo, d, h || 0, m || 0, 0, 0) - (3 * 60 + 30) * 60 * 1000
      const startIso = new Date(utcMs).toISOString()

      const res = await fetch(`/api/bookings/${rescheduleBooking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ startTime: startIso }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در تغییر زمان نوبت.')
        return
      }

      setBookings((current) =>
        current.map((b) =>
          b.id === rescheduleBooking.id
            ? {
                ...b,
                startTime: data.booking.startTime,
                endTime: data.booking.endTime,
                jalaliDate: data.booking.jalaliDate,
                timeLabel: data.booking.timeLabel,
                status: data.booking.status,
              }
            : b,
        ),
      )
      setMessage(data.message || 'زمان رزرو تغییر کرد.')
      setRescheduleBooking(null)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setRescheduling(false)
    }
  }

  const expandedBooking = bookings.find((b) => b.id === expandedIntakeId)

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">رزروها و صف تایید</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">نوبت‌های من</h1>
        <p className="mt-1 text-sm text-slate-500">
          مدیریت نوبت‌های قطعی، بررسی درخواست‌های نیازمند تایید، تغییر زمان و پاسخ‌های فرم پذیرش.
        </p>
      </div>

      {error && (
        <div
          data-testid="bookings-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {message && (
        <div
          data-testid="bookings-success"
          className="rounded-xl border border-green-200 bg-green-100 p-3 text-sm text-green-800"
        >
          {message}
        </div>
      )}

      {expandedBooking && (expandedBooking.intakeAnswers?.length ?? 0) > 0 && (
        <div className="surface p-5" data-testid="booking-intake-drawer">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold text-slate-900">
              پاسخ‌های فرم پذیرش — {expandedBooking.attendeeName}
            </h2>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setExpandedIntakeId(null)}
            >
              بستن
            </Button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {expandedBooking.intakeAnswers!.map((ans) => (
              <div
                key={ans.fieldId}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <p className="font-semibold text-slate-600">{ans.labelFa}</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {Array.isArray(ans.value)
                    ? ans.value.join('، ')
                    : typeof ans.value === 'boolean'
                      ? ans.value
                        ? 'بله'
                        : 'خیر'
                      : String(ans.value)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {rescheduleBooking && (
        <div className="surface p-5 sm:p-6" data-testid="reschedule-panel">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                تغییر زمان نوبت — {rescheduleBooking.eventTitle}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                متقاضی: {rescheduleBooking.attendeeName}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRescheduleBooking(null)}
            >
              انصراف
            </Button>
          </div>

          <form onSubmit={submitReschedule} className="mt-5 space-y-4">
            <JalaliDatePicker value={rescheduleDate} onChange={setRescheduleDate} />
            <div>
              <label className="field-label" htmlFor="reschedule-time-input">
                ساعت جدید (به وقت تهران)
              </label>
              <input
                id="reschedule-time-input"
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
                className="field max-w-xs"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRescheduleBooking(null)}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={rescheduling || !rescheduleDate}>
                {rescheduling ? 'در حال ثبت...' : 'تأیید تغییر زمان'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {rejectModalBooking && (
        <form
          onSubmit={submitRejectBooking}
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 space-y-3"
        >
          <p className="text-sm font-semibold text-amber-900">
            رد درخواست نوبت — {rejectModalBooking.attendeeName}
          </p>
          <input
            type="text"
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
            placeholder="علت رد درخواست (اختیاری)"
            className="field bg-white text-xs"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="destructive">
              ثبت رد درخواست
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRejectModalBooking(null)}
            >
              انصراف
            </Button>
          </div>
        </form>
      )}

      {cancelModalBooking && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="cancel-confirm-dialog"
          className="rounded-2xl border border-red-200 bg-red-50/70 p-5"
        >
          <p className="text-sm font-semibold text-red-900">
            آیا از لغو این نوبت مطمئن هستید؟
          </p>
          <p className="mt-1 text-xs text-red-700">
            {cancelModalBooking.eventTitle} — {cancelModalBooking.attendeeName} (
            {toPersianDigits(cancelModalBooking.jalaliDate)})
          </p>
          <div className="mt-4 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={cancellingId === cancelModalBooking.id}
              onClick={confirmCancel}
            >
              {cancellingId === cancelModalBooking.id ? 'در حال لغو...' : 'بله، لغو شود'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCancelModalBooking(null)}
            >
              انصراف
            </Button>
          </div>
        </div>
      )}

      <div className="table-shell overflow-x-auto">
        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">رویداد و متخصص</th>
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
              bookings.map((b) => {
                const pendingReschedule = (b.rescheduleRequests ?? []).find(
                  (r) => r.status === 'PENDING',
                )
                return (
                  <tr key={b.id} className="table-row">
                    <td className="px-5 py-4">
                      <p className="font-medium text-slate-900">{b.eventTitle}</p>
                      {b.staffName && (
                        <p className="mt-0.5 text-xs text-slate-500">متخصص: {b.staffName}</p>
                      )}
                      {b.paymentMethod && b.paymentMethod !== 'FREE' && (
                        <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {b.paymentMethod === 'ONLINE'
                            ? 'پرداخت آنلاین'
                            : b.paymentMethod === 'CASH'
                              ? 'پرداخت نقدی'
                              : 'اشتراک باشگاه'}
                          {b.netAmountToman && b.netAmountToman > 0
                            ? ` · ${toPersianDigits(new Intl.NumberFormat('en-US').format(b.netAmountToman))} تومان`
                            : ''}
                          {b.paymentStatus === 'PAID' ? ' · تسویه‌شده' : ' · در انتظار پرداخت'}
                        </p>
                      )}
                      {(b.intakeAnswers?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setExpandedIntakeId(b.id)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                        >
                          <ClipboardList className="h-3 w-3" aria-hidden />
                          مشاهدهٔ فرم ({toPersianDigits(String(b.intakeAnswers!.length))})
                        </button>
                      )}
                      {pendingReschedule && (
                        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                          <p>
                            درخواست تغییر به {toPersianDigits(pendingReschedule.proposedJalaliDate)}{' '}
                            ساعت {toPersianDigits(pendingReschedule.proposedTimeLabel)}
                          </p>
                          <div className="mt-1.5 flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRescheduleRequestDecision(pendingReschedule.id, 'APPROVE')
                              }
                              className="rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white"
                            >
                              موافقت
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRescheduleRequestDecision(pendingReschedule.id, 'DECLINE')
                              }
                              className="rounded bg-slate-200 px-2 py-0.5 font-semibold text-slate-800"
                            >
                              رد
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-slate-700">{b.attendeeName}</td>
                    <td className="px-5 py-4 text-slate-500" dir="ltr">
                      {b.attendeePhone}
                    </td>
                    <td className="px-5 py-4 text-slate-600 tabular-nums">
                      {toPersianDigits(b.jalaliDate)}
                    </td>
                    <td className="px-5 py-4 text-slate-600 tabular-nums">
                      {toPersianDigits(b.timeLabel)}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`status-pill ${
                          b.status === 'confirmed'
                            ? 'bg-emerald-50 text-emerald-700'
                            : b.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-50 text-amber-800'
                              : b.status === 'cancelled' || b.status === 'rejected'
                                ? 'bg-red-50 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {b.status === 'confirmed'
                          ? 'تأیید شده'
                          : b.status === 'PENDING_APPROVAL'
                            ? 'در انتظار تایید'
                            : b.status === 'cancelled'
                              ? 'لغو شده'
                              : b.status === 'rejected'
                                ? 'رد شده'
                                : b.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      {b.status === 'PENDING_APPROVAL' && (
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleApproveBooking(b)}
                            data-testid="approve-booking-btn"
                          >
                            <Check className="ml-1 h-3.5 w-3.5" aria-hidden />
                            تایید
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRejectModalBooking(b)
                              setRejectionReason('')
                            }}
                          >
                            <X className="ml-1 h-3.5 w-3.5" aria-hidden />
                            رد
                          </Button>
                        </div>
                      )}
                      {b.status === 'confirmed' && (
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openReschedule(b)}
                          >
                            تغییر زمان
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={cancellingId === b.id}
                            onClick={() => setCancelModalBooking(b)}
                          >
                            لغو
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
