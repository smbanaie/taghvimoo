// src/app/dashboard/bookings/page.tsx
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  List,
  Plus,
  Printer,
  Search,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import type { SessionUser } from '@/lib/auth/session'

type Booking = {
  id: string
  eventTypeId: string
  eventTitle: string
  businessId?: string | null
  branchId?: string | null
  staffMemberId?: string | null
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
  sourceChannel?: string
  bookingOrigin?: string | null
  meetingUrl?: string | null
  checkedInAt?: string | null
  notes?: string | null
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

type ServiceOption = {
  id: string
  titleFa: string
  duration: number
  priceToman: number
  capacity: number
  branchId?: string | null
  allowCash?: boolean
  allowOnline?: boolean
}

type BranchOption = { id: string; name: string }
type StaffOption = { id: string; displayName: string; branchId?: string | null; isActive?: boolean; isBookable?: boolean }

type ViewMode = 'list' | 'day' | 'week' | 'roster'

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  confirmed: { label: 'تأیید شده', cls: 'bg-emerald-50 text-emerald-700' },
  PENDING_APPROVAL: { label: 'در انتظار تأیید', cls: 'bg-amber-50 text-amber-800' },
  completed: { label: 'انجام شده', cls: 'bg-sky-50 text-sky-700' },
  no_show: { label: 'عدم حضور', cls: 'bg-orange-50 text-orange-800' },
  cancelled: { label: 'لغو شده', cls: 'bg-red-50 text-red-700' },
  rejected: { label: 'رد شده', cls: 'bg-red-50 text-red-700' },
}

const ORIGIN_LABELS: Record<string, string> = {
  WALK_IN: 'حضوری',
  PHONE: 'تلفنی',
  STAFF: 'ثبت کارشناس',
  ONLINE: 'آنلاین',
}

function safeHref(url?: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

function formatToman(amount?: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(amount ?? 0))} تومان`
}

function tehranDateKey(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso))
}

function tehranIsoFromDateAndTime(date: Date, hhmm: string): string {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10))
  const y = date.getFullYear()
  const mo = date.getMonth()
  const d = date.getDate()
  const utcMs = Date.UTC(y, mo, d, h || 0, m || 0, 0, 0) - (3 * 60 + 30) * 60 * 1000
  return new Date(utcMs).toISOString()
}

export default function MyBookingsPage() {
  const { activeBusinessId, activeBusiness, allBusinessesMode, loadingWorkspaces } = useWorkspace()
  const [session, setSession] = useState<SessionUser | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [services, setServices] = useState<ServiceOption[]>([])
  const [branches, setBranches] = useState<BranchOption[]>([])
  const [staffList, setStaffList] = useState<StaffOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)

  // View & filters
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [branchFilter, setBranchFilter] = useState('ALL')
  const [staffFilter, setStaffFilter] = useState('ALL')
  const [dateFilter, setDateFilter] = useState<string>('')
  const [selectedDayIso, setSelectedDayIso] = useState<string>(() => tehranDateKey(new Date().toISOString()))

  // Modals / Drawers
  const [cancelModalBooking, setCancelModalBooking] = useState<Booking | null>(null)
  const [rejectModalBooking, setRejectModalBooking] = useState<Booking | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [expandedIntakeId, setExpandedIntakeId] = useState<string | null>(null)
  const [meetingBooking, setMeetingBooking] = useState<Booking | null>(null)
  const [meetingUrlDraft, setMeetingUrlDraft] = useState('')
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null)

  // Reschedule state
  const [rescheduleBooking, setRescheduleBooking] = useState<Booking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState<Date | null>(null)
  const [rescheduleTime, setRescheduleTime] = useState('10:00')
  const [rescheduling, setRescheduling] = useState(false)

  // Walk-in / Phone Booking modal
  const [walkInOpen, setWalkInOpen] = useState(false)
  const [walkInOrigin, setWalkInOrigin] = useState<'WALK_IN' | 'PHONE'>('WALK_IN')
  const [walkInServiceId, setWalkInServiceId] = useState('')
  const [walkInBranchId, setWalkInBranchId] = useState('')
  const [walkInStaffId, setWalkInStaffId] = useState('any')
  const [walkInName, setWalkInName] = useState('')
  const [walkInPhone, setWalkInPhone] = useState('')
  const [walkInDate, setWalkInDate] = useState<Date | null>(() => new Date())
  const [walkInTime, setWalkInTime] = useState('11:00')
  const [walkInPayment, setWalkInPayment] = useState<'CASH' | 'FREE'>('CASH')
  const [walkInNotes, setWalkInNotes] = useState('')
  const [submittingWalkIn, setSubmittingWalkIn] = useState(false)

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

  const loadBusinessMeta = useCallback(async () => {
    if (allBusinessesMode || !activeBusinessId) {
      setServices([])
      setBranches([])
      setStaffList([])
      return
    }
    try {
      const [svcRes, bizRes] = await Promise.all([
        fetch(`/api/v1/services?businessId=${encodeURIComponent(activeBusinessId)}`, {
          credentials: 'include',
        }),
        fetch(`/api/v1/businesses/${encodeURIComponent(activeBusinessId)}`, {
          credentials: 'include',
        }),
      ])
      if (svcRes.ok) {
        const svcData = await svcRes.json()
        const list: ServiceOption[] = Array.isArray(svcData.services)
          ? svcData.services
          : Array.isArray(svcData.eventTypes)
            ? svcData.eventTypes
            : []
        setServices(list)
        if (list.length > 0) setWalkInServiceId((prev) => prev || list[0].id)
      }
      if (bizRes.ok) {
        const bizData = await bizRes.json()
        const bizBranches: BranchOption[] = Array.isArray(bizData.business?.branches)
          ? bizData.business.branches
          : Array.isArray(bizData.branches)
            ? bizData.branches
            : []
        const bizStaff: StaffOption[] = Array.isArray(bizData.business?.members)
          ? bizData.business.members
          : Array.isArray(bizData.staff)
            ? bizData.staff
            : []
        setBranches(bizBranches)
        setStaffList(bizStaff.filter((s) => s.isActive !== false))
        if (bizBranches.length > 0) setWalkInBranchId((prev) => prev || bizBranches[0].id)
      }
    } catch {
      // Metadata enhances filters & walk-in creation without blocking booking list.
    }
  }, [activeBusinessId, allBusinessesMode])

  useEffect(() => {
    fetchCurrentSession().then((s) => {
      setSession(s)
      if (!s) setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (session && !loadingWorkspaces) {
      void loadBookings()
      void loadBusinessMeta()
    }
  }, [session, loadingWorkspaces, loadBookings, loadBusinessMeta])

  const serviceCapacityMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const s of services) map.set(s.id, s.capacity || 1)
    return map
  }, [services])

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return bookings.filter((b) => {
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false
      if (branchFilter !== 'ALL' && b.branchId !== branchFilter) return false
      if (staffFilter !== 'ALL' && b.staffMemberId !== staffFilter) return false
      if (dateFilter && tehranDateKey(b.startTime) !== dateFilter) return false
      if (q) {
        const hay = `${b.attendeeName} ${b.attendeePhone} ${b.eventTitle} ${b.staffName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [bookings, statusFilter, branchFilter, staffFilter, dateFilter, searchQuery])

  const dayBookings = useMemo(
    () =>
      filteredBookings
        .filter((b) => tehranDateKey(b.startTime) === selectedDayIso)
        .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()),
    [filteredBookings, selectedDayIso],
  )

  const weekColumns = useMemo(() => {
    const anchor = new Date(`${selectedDayIso}T12:00:00Z`)
    const cols: Array<{ iso: string; label: string; items: Booking[] }> = []
    for (let i = 0; i < 7; i++) {
      const d = new Date(anchor.getTime() + i * 86400000)
      const iso = tehranDateKey(d.toISOString())
      cols.push({
        iso,
        label: toPersianDigits(formatJalali(toJalaliDisplay(d))),
        items: filteredBookings.filter((b) => tehranDateKey(b.startTime) === iso),
      })
    }
    return cols
  }, [filteredBookings, selectedDayIso])

  const rosterGroups = useMemo(() => {
    const map = new Map<
      string,
      { key: string; eventTypeId: string; eventTitle: string; jalaliDate: string; timeLabel: string; startTime: string; capacity: number; items: Booking[] }
    >()
    for (const b of filteredBookings) {
      if (b.status === 'cancelled' || b.status === 'rejected') continue
      const key = `${b.eventTypeId}:${b.startTime}`
      const existing = map.get(key)
      if (existing) {
        existing.items.push(b)
      } else {
        map.set(key, {
          key,
          eventTypeId: b.eventTypeId,
          eventTitle: b.eventTitle,
          jalaliDate: b.jalaliDate,
          timeLabel: b.timeLabel,
          startTime: b.startTime,
          capacity: serviceCapacityMap.get(b.eventTypeId) ?? 1,
          items: [b],
        })
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    )
  }, [filteredBookings, serviceCapacityMap])

  if (loading || !session) return null

  const runPatchAction = async (
    booking: Booking,
    payload: Record<string, unknown>,
    successMsg: string,
  ) => {
    setActionBusyId(booking.id)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در اجرای عملیات.')
        return false
      }
      if (data.booking) {
        setBookings((curr) =>
          curr.map((b) => (b.id === booking.id ? { ...b, ...data.booking } : b)),
        )
      } else {
        await loadBookings()
      }
      setMessage(successMsg)
      return true
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
      return false
    } finally {
      setActionBusyId(null)
    }
  }

  const confirmCancel = async () => {
    if (!cancelModalBooking) return
    const ok = await runPatchAction(
      cancelModalBooking,
      { status: 'cancelled' },
      'نوبت با موفقیت لغو شد.',
    )
    if (ok) setCancelModalBooking(null)
  }

  const submitRejectBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectModalBooking) return
    const ok = await runPatchAction(
      rejectModalBooking,
      { action: 'reject', rejectionReason },
      'درخواست نوبت رد شد.',
    )
    if (ok) {
      setRejectModalBooking(null)
      setRejectionReason('')
    }
  }

  const submitMeetingUrl = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!meetingBooking) return
    const ok = await runPatchAction(
      meetingBooking,
      { action: 'set_meeting_url', meetingUrl: meetingUrlDraft.trim() || null },
      'لینک جلسه آنلاین ذخیره شد.',
    )
    if (ok) {
      setMeetingBooking(null)
      setMeetingUrlDraft('')
    }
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
        ? 'درخواست تغییر زمان مشتری تأیید و اعمال شد.'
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
    try {
      const startIso = tehranIsoFromDateAndTime(rescheduleDate, rescheduleTime)
      const ok = await runPatchAction(
        rescheduleBooking,
        { startTime: startIso },
        'زمان رزرو تغییر کرد.',
      )
      if (ok) setRescheduleBooking(null)
    } finally {
      setRescheduling(false)
    }
  }

  const submitWalkIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!walkInServiceId || !walkInDate) return
    setSubmittingWalkIn(true)
    setError(null)
    setMessage(null)
    try {
      const chosenSvc = services.find((s) => s.id === walkInServiceId)
      const paymentMethod =
        chosenSvc && chosenSvc.priceToman > 0 ? walkInPayment : 'FREE'
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          eventTypeId: walkInServiceId,
          branchId: walkInBranchId || null,
          staffMemberId: walkInStaffId === 'any' ? null : walkInStaffId,
          attendeeName: walkInName.trim(),
          attendeePhone: walkInPhone.trim(),
          startTime: tehranIsoFromDateAndTime(walkInDate, walkInTime),
          paymentMethod,
          bookingOrigin: walkInOrigin,
          notes: walkInNotes.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت نوبت.')
        return
      }
      setWalkInOpen(false)
      setWalkInName('')
      setWalkInPhone('')
      setWalkInNotes('')
      setMessage('نوبت حضوری/تلفنی با موفقیت ثبت شد.')
      await loadBookings()
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSubmittingWalkIn(false)
    }
  }

  const csvUrl =
    !allBusinessesMode && activeBusinessId
      ? `/api/bookings?businessId=${encodeURIComponent(activeBusinessId)}&format=csv`
      : '/api/bookings?format=csv'

  const expandedBooking = bookings.find((b) => b.id === expandedIntakeId)

  const renderActionButtons = (b: Booking) => {
    const busy = actionBusyId === b.id
    const safeMeeting = safeHref(b.meetingUrl)
    return (
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {b.status === 'PENDING_APPROVAL' && (
          <>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => runPatchAction(b, { action: 'approve' }, 'نوبت تأیید و قطعی شد.')}
              data-testid="approve-booking-btn"
            >
              <Check className="ml-1 h-3.5 w-3.5" aria-hidden />
              تأیید
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setRejectModalBooking(b)
                setRejectionReason('')
              }}
            >
              <X className="ml-1 h-3.5 w-3.5" aria-hidden />
              رد
            </Button>
          </>
        )}

        {b.status === 'confirmed' && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                runPatchAction(
                  b,
                  { action: b.checkedInAt ? 'uncheck_in' : 'check_in' },
                  b.checkedInAt ? 'ثبت حضور برداشته شد.' : 'حضور مشتری ثبت شد.',
                )
              }
              title="ثبت حضور"
            >
              <UserCheck className="ml-1 h-3.5 w-3.5" aria-hidden />
              {b.checkedInAt ? 'حاضر' : 'ثبت حضور'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => runPatchAction(b, { action: 'complete' }, 'نوبت انجام‌شده ثبت شد.')}
              data-testid="complete-booking-btn"
            >
              <CheckCircle2 className="ml-1 h-3.5 w-3.5" aria-hidden />
              انجام شد
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => runPatchAction(b, { action: 'no_show' }, 'وضعیت عدم حضور ثبت شد.')}
            >
              عدم حضور
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => openReschedule(b)}>
              تغییر زمان
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setCancelModalBooking(b)}
            >
              لغو
            </Button>
          </>
        )}

        {b.paymentMethod === 'CASH' && b.paymentStatus !== 'SETTLED_CASH' && b.paymentStatus !== 'PAID' && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              runPatchAction(b, { action: 'mark_paid_cash' }, 'پرداخت نقدی تسویه شد.')
            }
            data-testid="mark-cash-paid-btn"
          >
            تسویه نقدی
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setMeetingBooking(b)
            setMeetingUrlDraft(b.meetingUrl ?? '')
          }}
          title="لینک جلسه آنلاین"
        >
          <Video className="h-3.5 w-3.5" aria-hidden />
        </Button>

        {safeMeeting && (
          <a
            href={safeMeeting}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center rounded-lg border border-sky-200 bg-sky-50 px-2 text-xs font-medium text-sky-700 hover:bg-sky-100"
            title="ورود به جلسه"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        )}

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setReceiptBooking(b)}
          title="رسید چاپی"
        >
          <Printer className="h-3.5 w-3.5" aria-hidden />
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">رزروها و میز پذیرش</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            مدیریت نوبت‌ها{activeBusiness ? ` — ${activeBusiness.name}` : ''}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            صف تأیید، ثبت نوبت حضوری و تلفنی، حضور و غیاب کلاس، لینک جلسه و تسویه نقدی.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!allBusinessesMode && activeBusinessId && (
            <Button
              type="button"
              onClick={() => setWalkInOpen(true)}
              data-testid="open-walkin-modal-btn"
            >
              <Plus className="ml-1.5 h-4 w-4" aria-hidden />
              ثبت نوبت حضوری / تلفنی
            </Button>
          )}
          <a
            href={csvUrl}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            data-testid="export-bookings-csv"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            خروجی CSV
          </a>
        </div>
      </div>

      {/* Filters + View Switcher */}
      <div className="surface p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جست‌وجو بر اساس نام، تلفن یا خدمت..."
              className="field pr-9 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="field text-xs"
            aria-label="فیلتر وضعیت"
          >
            <option value="ALL">همهٔ وضعیت‌ها</option>
            <option value="PENDING_APPROVAL">در انتظار تأیید</option>
            <option value="confirmed">تأیید شده</option>
            <option value="completed">انجام شده</option>
            <option value="no_show">عدم حضور</option>
            <option value="cancelled">لغو شده</option>
            <option value="rejected">رد شده</option>
          </select>
          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
            className="field text-xs"
            aria-label="فیلتر متخصص"
          >
            <option value="ALL">همهٔ متخصصان</option>
            {staffList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </select>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="field text-xs"
            aria-label="فیلتر شعبه"
          >
            <option value="ALL">همهٔ شعب</option>
            {branches.map((br) => (
              <option key={br.id} value={br.id}>
                {br.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="حالت نمایش نوبت‌ها">
            {[
              { id: 'list' as ViewMode, label: 'لیست', icon: List },
              { id: 'day' as ViewMode, label: 'روزانه', icon: CalendarDays },
              { id: 'week' as ViewMode, label: 'هفتگی', icon: CalendarDays },
              { id: 'roster' as ViewMode, label: 'حضور و غیاب کلاس', icon: Users },
            ].map((tab) => {
              const Icon = tab.icon
              const active = viewMode === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>{toPersianDigits(String(filteredBookings.length))} نوبت</span>
            {(viewMode === 'day' || viewMode === 'week') && (
              <input
                type="date"
                value={selectedDayIso}
                onChange={(e) => setSelectedDayIso(e.target.value)}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                aria-label="تاریخ مبنا"
              />
            )}
            {viewMode === 'list' && dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-primary underline"
              >
                حذف فیلتر تاریخ
              </button>
            )}
          </div>
        </div>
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

      {/* Walk-in / Phone Booking Modal */}
      {walkInOpen && (
        <form
          onSubmit={submitWalkIn}
          className="surface border-2 border-primary/20 p-5 sm:p-6 space-y-4"
          data-testid="walkin-modal"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">ثبت نوبت حضوری یا تلفنی</h2>
              <p className="text-xs text-slate-500">بدون نیاز به پرداخت آنلاین و با تأیید فوری.</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => setWalkInOpen(false)}>
              بستن
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="field-label">نوع پذیرش</label>
              <select
                value={walkInOrigin}
                onChange={(e) => setWalkInOrigin(e.target.value as 'WALK_IN' | 'PHONE')}
                className="field text-xs"
              >
                <option value="WALK_IN">مراجعه حضوری</option>
                <option value="PHONE">رزرو تلفنی</option>
              </select>
            </div>
            <div>
              <label className="field-label">خدمت</label>
              <select
                value={walkInServiceId}
                onChange={(e) => setWalkInServiceId(e.target.value)}
                className="field text-xs"
                required
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.titleFa} ({toPersianDigits(String(s.duration))} دقیقه)
                  </option>
                ))}
              </select>
            </div>
            {branches.length > 0 && (
              <div>
                <label className="field-label">شعبه</label>
                <select
                  value={walkInBranchId}
                  onChange={(e) => setWalkInBranchId(e.target.value)}
                  className="field text-xs"
                >
                  {branches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="field-label">متخصص</label>
              <select
                value={walkInStaffId}
                onChange={(e) => setWalkInStaffId(e.target.value)}
                className="field text-xs"
              >
                <option value="any">اولین متخصص آزاد</option>
                {staffList
                  .filter((s) => s.isBookable !== false)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.displayName}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="field-label">نام مشتری</label>
              <input
                type="text"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder="مثلاً سارا احمدی"
                className="field text-xs"
                required
              />
            </div>
            <div>
              <label className="field-label">شماره همراه</label>
              <input
                type="tel"
                dir="ltr"
                value={walkInPhone}
                onChange={(e) => setWalkInPhone(e.target.value)}
                placeholder="09120000000"
                className="field text-xs"
                required
              />
            </div>
            <div>
              <label className="field-label">ساعت (تهران)</label>
              <input
                type="time"
                value={walkInTime}
                onChange={(e) => setWalkInTime(e.target.value)}
                className="field text-xs"
                required
              />
            </div>
            <div>
              <label className="field-label">روش پرداخت</label>
              <select
                value={walkInPayment}
                onChange={(e) => setWalkInPayment(e.target.value as 'CASH' | 'FREE')}
                className="field text-xs"
              >
                <option value="CASH">نقدی در محل</option>
                <option value="FREE">رایگان / بدون دریافت</option>
              </select>
            </div>
            <div>
              <label className="field-label">یادداشت پذیرش</label>
              <input
                type="text"
                value={walkInNotes}
                onChange={(e) => setWalkInNotes(e.target.value)}
                placeholder="اختیاری"
                className="field text-xs"
              />
            </div>
          </div>

          <JalaliDatePicker value={walkInDate} onChange={setWalkInDate} />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setWalkInOpen(false)}>
              انصراف
            </Button>
            <Button type="submit" disabled={submittingWalkIn || !walkInServiceId || !walkInDate}>
              {submittingWalkIn ? 'در حال ثبت...' : 'ثبت قطعی نوبت'}
            </Button>
          </div>
        </form>
      )}

      {/* Meeting URL Editor */}
      {meetingBooking && (
        <form onSubmit={submitMeetingUrl} className="surface p-5 space-y-3" data-testid="meeting-url-panel">
          <p className="text-sm font-bold text-slate-900">
            لینک جلسه آنلاین — {meetingBooking.attendeeName}
          </p>
          <input
            type="url"
            dir="ltr"
            value={meetingUrlDraft}
            onChange={(e) => setMeetingUrlDraft(e.target.value)}
            placeholder="https://meet.jit.si/..."
            className="field text-xs"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm">
              ذخیره لینک
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setMeetingBooking(null)}
            >
              انصراف
            </Button>
          </div>
        </form>
      )}

      {/* Printable Receipt */}
      {receiptBooking && (
        <div
          className="surface border border-slate-300 bg-white p-6 space-y-3 print:border-0 print:shadow-none"
          data-testid="booking-receipt"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">رسید نوبت</h2>
              <p className="text-xs text-slate-500">{activeBusiness?.name || 'تایم‌تیبل'}</p>
            </div>
            <div className="flex gap-2 print:hidden">
              <Button type="button" size="sm" onClick={() => window.print()}>
                <Printer className="ml-1 h-3.5 w-3.5" aria-hidden />
                چاپ
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setReceiptBooking(null)}
              >
                بستن
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500">نام مشتری: </span>
              <strong className="text-slate-900">{receiptBooking.attendeeName}</strong>
            </div>
            <div>
              <span className="text-slate-500">تلفن: </span>
              <strong dir="ltr">{receiptBooking.attendeePhone}</strong>
            </div>
            <div>
              <span className="text-slate-500">خدمت: </span>
              <strong>{receiptBooking.eventTitle}</strong>
            </div>
            <div>
              <span className="text-slate-500">متخصص: </span>
              <strong>{receiptBooking.staffName || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">تاریخ و ساعت: </span>
              <strong className="tabular-nums">
                {toPersianDigits(receiptBooking.jalaliDate)} · {toPersianDigits(receiptBooking.timeLabel)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">مبلغ خالص: </span>
              <strong className="tabular-nums">{formatToman(receiptBooking.netAmountToman)}</strong>
            </div>
          </div>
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
              disabled={actionBusyId === cancelModalBooking.id}
              onClick={confirmCancel}
            >
              {actionBusyId === cancelModalBooking.id ? 'در حال لغو...' : 'بله، لغو شود'}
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

      {/* VIEW: DAY */}
      {viewMode === 'day' && (
        <div className="surface p-5 space-y-3" data-testid="bookings-day-view">
          <h2 className="text-sm font-bold text-slate-900">
            برنامهٔ روز {toPersianDigits(formatJalali(toJalaliDisplay(new Date(`${selectedDayIso}T12:00:00Z`))))}
          </h2>
          {dayBookings.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              نوبتی برای این روز ثبت نشده است.
            </p>
          ) : (
            <div className="space-y-2.5">
              {dayBookings.map((b) => {
                const st = STATUS_LABELS[b.status] ?? {
                  label: b.status,
                  cls: 'bg-slate-100 text-slate-600',
                }
                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-3">
                      <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                        {toPersianDigits(b.timeLabel)}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {b.attendeeName} — {b.eventTitle}
                        </p>
                        <p className="text-xs text-slate-500">
                          {b.staffName ? `متخصص: ${b.staffName} · ` : ''}
                          <span dir="ltr">{b.attendeePhone}</span>
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`status-pill ${st.cls}`}>{st.label}</span>
                      {renderActionButtons(b)}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW: WEEK */}
      {viewMode === 'week' && (
        <div
          className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
          data-testid="bookings-week-view"
        >
          {weekColumns.map((col) => (
            <div key={col.iso} className="surface p-3 space-y-2">
              <p className="border-b border-slate-100 pb-2 text-center text-xs font-bold text-slate-700 tabular-nums">
                {col.label}
              </p>
              {col.items.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-slate-400">آزاد</p>
              ) : (
                col.items.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px]"
                  >
                    <p className="font-bold text-slate-900 tabular-nums">
                      {toPersianDigits(b.timeLabel)} · {b.attendeeName}
                    </p>
                    <p className="truncate text-slate-600">{b.eventTitle}</p>
                    {b.staffName && <p className="truncate text-slate-400">{b.staffName}</p>}
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      )}

      {/* VIEW: CLASS ROSTER */}
      {viewMode === 'roster' && (
        <div className="space-y-4" data-testid="bookings-roster-view">
          {rosterGroups.length === 0 ? (
            <div className="surface p-10 text-center text-sm text-slate-500">
              جلسه‌ای برای نمایش لیست حضور و غیاب یافت نشد.
            </div>
          ) : (
            rosterGroups.map((group) => {
              const checkedInCount = group.items.filter((i) => Boolean(i.checkedInAt)).length
              return (
                <div key={group.key} className="surface p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{group.eventTitle}</h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {toPersianDigits(group.jalaliDate)} · ساعت {toPersianDigits(group.timeLabel)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-semibold tabular-nums">
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700">
                        ظرفیت: {toPersianDigits(String(group.items.length))} /{' '}
                        {toPersianDigits(String(Math.max(group.capacity, group.items.length)))}
                      </span>
                      <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700">
                        حاضر: {toPersianDigits(String(checkedInCount))}
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div>
                          <p className="text-sm font-medium text-slate-900">{item.attendeeName}</p>
                          <p className="text-xs text-slate-500" dir="ltr">
                            {item.attendeePhone}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant={item.checkedInAt ? 'default' : 'outline'}
                          disabled={actionBusyId === item.id}
                          onClick={() =>
                            runPatchAction(
                              item,
                              { action: item.checkedInAt ? 'uncheck_in' : 'check_in' },
                              item.checkedInAt ? 'ثبت حضور برداشته شد.' : 'حضور ثبت شد.',
                            )
                          }
                          data-testid="roster-checkin-btn"
                        >
                          <UserCheck className="ml-1 h-3.5 w-3.5" aria-hidden />
                          {item.checkedInAt ? 'حاضر ✓' : 'ثبت حضور'}
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* VIEW: LIST */}
      {viewMode === 'list' && (
        <div className="space-y-1.5">
          <p className="px-1 text-[11px] text-slate-500 lg:hidden">
            ← برای مشاهدهٔ همهٔ ستون‌ها و دکمه‌های عملیات، جدول را به چپ بکشید.
          </p>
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
              {filteredBookings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-14 text-center text-sm text-slate-500">
                    هیچ نوبتی با این فیلترها یافت نشد.
                  </td>
                </tr>
              ) : (
                filteredBookings.map((b) => {
                  const pendingReschedule = (b.rescheduleRequests ?? []).find(
                    (r) => r.status === 'PENDING',
                  )
                  const st = STATUS_LABELS[b.status] ?? {
                    label: b.status,
                    cls: 'bg-slate-100 text-slate-600',
                  }
                  return (
                    <tr key={b.id} className="table-row">
                      <td className="px-5 py-4">
                        <p className="font-medium text-slate-900">{b.eventTitle}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          {b.staffName && <span>متخصص: {b.staffName}</span>}
                          {b.bookingOrigin && ORIGIN_LABELS[b.bookingOrigin] && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {ORIGIN_LABELS[b.bookingOrigin]}
                            </span>
                          )}
                          {b.checkedInAt && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              حاضر
                            </span>
                          )}
                        </div>
                        {b.paymentMethod && b.paymentMethod !== 'FREE' && (
                          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                            {b.paymentMethod === 'ONLINE'
                              ? 'پرداخت آنلاین'
                              : b.paymentMethod === 'CASH'
                                ? 'پرداخت نقدی'
                                : 'اشتراک باشگاه'}
                            {b.netAmountToman && b.netAmountToman > 0
                              ? ` · ${formatToman(b.netAmountToman)}`
                              : ''}
                            {b.paymentStatus === 'PAID' || b.paymentStatus === 'SETTLED_CASH'
                              ? ' · تسویه‌شده'
                              : ' · در انتظار پرداخت'}
                          </p>
                        )}
                        {b.notes && (
                          <p className="mt-0.5 text-[11px] text-slate-400">یادداشت: {b.notes}</p>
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
                        <span className={`status-pill ${st.cls}`}>{st.label}</span>
                      </td>
                      <td className="px-5 py-4 text-center">{renderActionButtons(b)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  )
}
