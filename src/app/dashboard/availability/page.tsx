// src/app/dashboard/availability/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarOff, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import {
  formatJalali,
  PERSIAN_WEEKDAYS,
  toJalaliDisplay,
  toPersianDigits,
} from '@/lib/jalali/adapter'

type AvailabilityRow = {
  id: string
  weekday: number
  startTime: string
  endTime: string
  isActive: boolean
  memberId?: string | null
  branchId?: string | null
}

type OverrideRow = {
  id: string
  businessId: string | null
  branchId: string | null
  memberId: string | null
  startAt: string
  endAt: string
  reason: string | null
  isFullDay: boolean
}

type BranchOption = { id: string; name: string }
type StaffOption = { id: string; displayName: string; branchId?: string | null }

function dateToYmdLocal(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`
}

function tehranHm(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))
}

export default function AvailabilityPage() {
  const { activeBusinessId, activeBusiness, allBusinessesMode, loadingWorkspaces } = useWorkspace()
  const [session, setSession] = useState<SessionUser | null>(null)
  const [rows, setRows] = useState<AvailabilityRow[]>([])
  const [overrides, setOverrides] = useState<OverrideRow[]>([])
  const [branches, setBranches] = useState<BranchOption[]>([])
  const [staffList, setStaffList] = useState<StaffOption[]>([])
  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState('')

  const [weekday, setWeekday] = useState(0)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('17:00')

  const [overrideDate, setOverrideDate] = useState<Date | null>(() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return d
  })
  const [overrideFullDay, setOverrideFullDay] = useState(true)
  const [overrideStart, setOverrideStart] = useState('12:00')
  const [overrideEnd, setOverrideEnd] = useState('14:00')
  const [overrideReason, setOverrideReason] = useState('')

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savingOverride, setSavingOverride] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const loadWorkspaceMeta = useCallback(async () => {
    if (allBusinessesMode || !activeBusinessId) {
      setBranches([])
      setStaffList([])
      setSelectedBranchId('')
      setSelectedMemberId('')
      return
    }
    try {
      const res = await fetch(`/api/v1/businesses/${encodeURIComponent(activeBusinessId)}`, {
        credentials: 'include',
      })
      if (!res.ok) return
      const data = await res.json()
      const bizBranches: BranchOption[] = Array.isArray(data.branches)
        ? data.branches
        : Array.isArray(data.business?.branches)
          ? data.business.branches
          : []
      const bizStaff: StaffOption[] = Array.isArray(data.staff)
        ? data.staff
        : Array.isArray(data.business?.members)
          ? data.business.members
          : []
      setBranches(bizBranches)
      setStaffList(bizStaff)
    } catch {
      // Keep page usable in personal mode
    }
  }, [activeBusinessId, allBusinessesMode])

  const loadAvailability = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (!allBusinessesMode && activeBusinessId) params.set('businessId', activeBusinessId)
      if (selectedMemberId) params.set('memberId', selectedMemberId)
      const qs = params.toString() ? `?${params.toString()}` : ''

      const [availRes, ovrRes] = await Promise.all([
        fetch(`/api/availability${qs}`, { credentials: 'include' }),
        fetch(
          `/api/availability/overrides${
            !allBusinessesMode && activeBusinessId
              ? `?businessId=${encodeURIComponent(activeBusinessId)}${
                  selectedBranchId ? `&branchId=${encodeURIComponent(selectedBranchId)}` : ''
                }${selectedMemberId ? `&memberId=${encodeURIComponent(selectedMemberId)}` : ''}`
              : ''
          }`,
          { credentials: 'include' },
        ),
      ])

      const availData = await availRes.json()
      if (!availRes.ok) throw new Error(availData.error || 'خطا در دریافت ساعت‌های کاری.')
      setRows(Array.isArray(availData.availability) ? availData.availability : [])

      if (ovrRes.ok) {
        const ovrData = await ovrRes.json()
        setOverrides(Array.isArray(ovrData.overrides) ? ovrData.overrides : [])
      }
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [activeBusinessId, allBusinessesMode, selectedBranchId, selectedMemberId])

  useEffect(() => {
    fetchCurrentSession().then((s) => {
      setSession(s)
      if (!s) setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (session && !loadingWorkspaces) {
      void loadWorkspaceMeta()
    }
  }, [session, loadingWorkspaces, loadWorkspaceMeta])

  useEffect(() => {
    if (session && !loadingWorkspaces) {
      void loadAvailability()
    }
  }, [session, loadingWorkspaces, loadAvailability])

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
        body: JSON.stringify({
          weekday,
          startTime,
          endTime,
          businessId: !allBusinessesMode ? activeBusinessId : null,
          branchId: selectedBranchId || null,
          memberId: selectedMemberId || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره ساعت کاری.')
        return
      }

      setRows((current) =>
        [...current, data.availability].sort(
          (a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime),
        ),
      )
      setMessage('بازه زمانی اضافه شد.')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const handleAddOverride = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!overrideDate) return
    setSavingOverride(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch('/api/availability/overrides', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId: !allBusinessesMode ? activeBusinessId : null,
          branchId: selectedBranchId || null,
          memberId: selectedMemberId || null,
          dateIso: dateToYmdLocal(overrideDate),
          isFullDay: overrideFullDay,
          startTime: overrideFullDay ? undefined : overrideStart,
          endTime: overrideFullDay ? undefined : overrideEnd,
          reason: overrideReason.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت تعطیلی یا مرخصی.')
        return
      }
      setOverrides((curr) => [...curr, data.override])
      setOverrideReason('')
      setMessage('تعطیلی / مرخصی با موفقیت ثبت شد و نوبت‌دهی این بازه بسته شد.')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSavingOverride(false)
    }
  }

  const handleDeleteOverride = async (id: string) => {
    setError(null)
    const res = await fetch(`/api/availability/overrides?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error || 'خطا در حذف تعطیلی.')
      return
    }
    setOverrides((curr) => curr.filter((o) => o.id !== id))
    setMessage('تعطیلی / مرخصی حذف شد.')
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
      setRows((current) => current.map((r) => (r.id === row.id ? data.availability : r)))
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">زمان‌بندی</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            ساعت کار و تعطیلات{activeBusiness ? ` — ${activeBusiness.name}` : ''}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            بازه‌های هفتگی، شیفت متخصصان و مرخصی یا تعطیلات خاص را مدیریت کنید.
          </p>
        </div>

        {(branches.length > 0 || staffList.length > 0) && (
          <div className="flex flex-wrap gap-2">
            {branches.length > 0 && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="field text-xs"
                aria-label="انتخاب شعبه"
              >
                <option value="">همهٔ شعب</option>
                {branches.map((br) => (
                  <option key={br.id} value={br.id}>
                    {br.name}
                  </option>
                ))}
              </select>
            )}
            {staffList.length > 0 && (
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="field text-xs"
                aria-label="انتخاب متخصص"
              >
                <option value="">برنامهٔ پیش‌فرض میزبان</option>
                {staffList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.displayName}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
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

      {/* Persian weekly grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" data-testid="weekly-grid">
        {PERSIAN_WEEKDAYS.map((label, index) => {
          const activeRanges = rows.filter((r) => r.weekday === index && r.isActive).length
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

      {/* Holidays & Days Off (BusyTime) */}
      <div className="surface p-5 sm:p-6 space-y-5" data-testid="holiday-overrides-section">
        <div className="flex items-start gap-3">
          <CalendarOff className="mt-0.5 h-5 w-5 text-amber-600" aria-hidden />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              تعطیلات رسمی، مرخصی و بستن بازهٔ زمانی
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              روزها یا ساعت‌های ثبت‌شده در این بخش از صفحهٔ رزرو عمومی حذف می‌شوند.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddOverride} className="space-y-4">
          <JalaliDatePicker value={overrideDate} onChange={setOverrideDate} />

          <div className="flex flex-wrap items-end gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={overrideFullDay}
                onChange={(e) => setOverrideFullDay(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              تمام روز تعطیل باشد
            </label>

            {!overrideFullDay && (
              <>
                <input
                  type="time"
                  value={overrideStart}
                  onChange={(e) => setOverrideStart(e.target.value)}
                  className="field w-32 text-xs"
                  aria-label="شروع عدم حضور"
                />
                <input
                  type="time"
                  value={overrideEnd}
                  onChange={(e) => setOverrideEnd(e.target.value)}
                  className="field w-32 text-xs"
                  aria-label="پایان عدم حضور"
                />
              </>
            )}

            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="علت (مثلاً مرخصی استحقاقی / تعطیلی عید)"
              className="field max-w-xs text-xs"
            />

            <Button type="submit" disabled={savingOverride || !overrideDate} data-testid="add-override-btn">
              {savingOverride ? 'در حال ثبت...' : 'ثبت تعطیلی'}
            </Button>
          </div>
        </form>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {overrides.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              هیچ تعطیلی یا مرخصی ثبت نشده است.
            </p>
          ) : (
            overrides.map((o) => {
              const memberName = o.memberId
                ? staffList.find((s) => s.id === o.memberId)?.displayName
                : null
              const branchName = o.branchId
                ? branches.find((b) => b.id === o.branchId)?.name
                : null
              return (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {toPersianDigits(formatJalali(toJalaliDisplay(new Date(o.startAt))))}
                      {o.isFullDay
                        ? ' · تمام روز'
                        : ` · ${toPersianDigits(tehranHm(o.startAt))} تا ${toPersianDigits(tehranHm(o.endAt))}`}
                    </p>
                    <p className="text-slate-500">
                      {o.reason || 'تعطیلی / مرخصی'}
                      {memberName ? ` · متخصص: ${memberName}` : ''}
                      {branchName ? ` · شعبه: ${branchName}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDeleteOverride(o.id)}
                  >
                    <Trash2 className="ml-1 h-3.5 w-3.5" aria-hidden />
                    حذف
                  </Button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
