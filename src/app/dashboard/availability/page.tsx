// src/app/dashboard/availability/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import { PERSIAN_WEEKDAYS, toPersianDigits } from '@/lib/jalali/adapter'

type AvailabilityRow = {
  id: string
  weekday: number
  startTime: string
  endTime: string
  isActive: boolean
}

export default function AvailabilityPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [rows, setRows] = useState<AvailabilityRow[]>([])
  const [weekday, setWeekday] = useState(0)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('17:00')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const loadAvailability = useCallback(async () => {
    try {
      const res = await fetch('/api/availability', { credentials: 'include' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'خطا در دریافت ساعت‌های کاری.')
      setRows(Array.isArray(data.availability) ? data.availability : [])
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCurrentSession().then((s) => {
      setSession(s)
      if (!s) {
        setLoading(false)
        return
      }
      loadAvailability()
    })
  }, [loadAvailability])

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)

    if (!startTime || !endTime) {
      setError('ساعت شروع و پایان را وارد کنید.')
      return
    }

    if (endTime <= startTime) {
      setError('ساعت پایان باید بعد از ساعت شروع باشد.')
      return
    }

    setSaving(true)

    try {
      const res = await fetch('/api/availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ weekday, startTime, endTime }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره ساعت کاری.')
        return
      }

      setRows((current) =>
        [...current, data.availability].sort(
          (a, b) =>
            a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
        ),
      )
      setMessage('بازه زمانی اضافه شد.')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (row: AvailabilityRow) => {
    setError(null)
    setMessage(null)

    try {
      const res = await fetch(`/api/availability/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ isActive: !row.isActive }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در بروزرسانی وضعیت.')
        return
      }

      setRows((current) =>
        current.map((r) => (r.id === row.id ? data.availability : r)),
      )
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    }
  }

  const handleDelete = async (row: AvailabilityRow) => {
    setError(null)
    setMessage(null)

    try {
      const res = await fetch(`/api/availability/${row.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'خطا در حذف ساعت کاری.')
        return
      }

      setRows((current) => current.filter((r) => r.id !== row.id))
      setConfirmDeleteId(null)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    }
  }

  if (loading || !session) return null

  return (
    <div className="space-y-7" data-testid="availability-page">
      <div>
        <p className="eyebrow">زمان‌بندی</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">ساعت کار هفتگی</h1>
        <p className="mt-1 text-sm text-slate-500">
          بازه‌های زمانی هفتگی خود را تعیین کنید تا مشتریان بتوانند در آن‌ها نوبت بگیرند.
        </p>
      </div>

      {error && (
        <div
          data-testid="availability-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {message && (
        <div
          data-testid="availability-message"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </div>
      )}

      {/* Persian weekly grid — pick the day you are editing */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" data-testid="weekly-grid">
        {PERSIAN_WEEKDAYS.map((label, index) => {
          const activeRanges = rows.filter(
            (r) => r.weekday === index && r.isActive,
          ).length
          const selected = weekday === index

          return (
            <button
              key={label}
              type="button"
              onClick={() => setWeekday(index)}
              aria-pressed={selected}
              className={`rounded-2xl border p-3 text-center transition ${
                selected
                  ? 'border-primary/30 bg-primary/5 text-primary shadow-sm ring-1 ring-primary/10'
                  : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span className="block text-sm font-semibold">{label}</span>
              <span
                className={`mt-1 block text-[11px] ${
                  selected ? 'text-primary/80' : 'text-slate-500'
                }`}
              >
                {activeRanges > 0
                  ? `${toPersianDigits(String(activeRanges))} بازه`
                  : 'بدون بازه'}
              </span>
            </button>
          )
        })}
      </div>

      <div className="surface p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">افزودن بازه زمانی</h2>
        <p className="mt-1 text-sm text-slate-500">
          روز مورد نظر را از شبکه هفتگی بالا انتخاب کنید.
        </p>
        <form onSubmit={handleAdd} className="mt-5 flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-36">
            <label className="field-label" htmlFor="start-time">
              ساعت شروع
            </label>
            <input
              id="start-time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="field"
              disabled={saving}
            />
          </div>
          <div className="w-full sm:w-36">
            <label className="field-label" htmlFor="end-time">
              ساعت پایان
            </label>
            <input
              id="end-time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="field"
              disabled={saving}
            />
          </div>
          <Button type="submit" disabled={saving}>
            {saving ? 'در حال ذخیره...' : 'افزودن بازه زمانی'}
          </Button>
        </form>
      </div>

      <div className="table-shell overflow-x-auto">
        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">روز</th>
              <th className="px-5 py-3 text-right font-medium">از ساعت</th>
              <th className="px-5 py-3 text-right font-medium">تا ساعت</th>
              <th className="px-5 py-3 text-right font-medium">وضعیت</th>
              <th className="px-5 py-3 text-center font-medium">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-14 text-center text-sm text-slate-500">
                  هنوز بازه زمانی ثبت نشده است.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="table-row">
                  <td className="px-5 py-4 font-medium text-slate-900">
                    {PERSIAN_WEEKDAYS[row.weekday]}
                  </td>
                  <td className="px-5 py-4 text-slate-600">{row.startTime}</td>
                  <td className="px-5 py-4 text-slate-600">{row.endTime}</td>
                  <td className="px-5 py-4">
                    <span
                      className={`status-pill ${
                        row.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          row.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                      {row.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleToggle(row)}
                      className="ml-2"
                    >
                      {row.isActive ? 'غیرفعال کردن' : 'فعال کردن'}
                    </Button>
                    {confirmDeleteId === row.id ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => handleDelete(row)}
                          className="ml-2"
                        >
                          تأیید حذف
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          انصراف
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteId(row.id)}
                      >
                        حذف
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
