// src/app/account/page.tsx
// Customer Bookings Portal ("نوبت‌های من")
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquareText,
  Phone,
  Store,
  User,
  Wallet,
  XCircle,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatIsoDateLocal, toPersianDigits } from '@/lib/jalali/adapter'

interface RescheduleRequestSummary {
  id: string
  proposedStartTime: string
  proposedTimeLabel: string
  proposedJalaliDate: string
  reason: string
  status: string
}

interface AccountBookingItem {
  id: string
  eventTypeId: string
  eventTitle: string
  businessId: string | null
  businessName: string
  businessSlug: string | null
  branchId: string | null
  branchName: string | null
  branchCity: string | null
  staffMemberId: string | null
  staffName: string | null
  attendeeName: string
  attendeePhone: string
  startTime: string
  endTime: string
  status: string
  paymentMethod: string
  paymentStatus: string
  netAmountToman: number
  rejectionReason: string | null
  bookingOrigin?: string | null
  meetingUrl?: string | null
  checkedInAt?: string | null
  jalaliDate: string
  timeLabel: string
  rescheduleRequests: RescheduleRequestSummary[]
  createdAt: string
}

function safeMeetingHref(url?: string | null): string | null {
  if (!url) return null
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null
}

interface CustomerProfileSummary {
  id: string
  name: string | null
  phoneNumber: string
}

type BookingFilterTab = 'all' | 'upcoming' | 'pending' | 'closed'

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  ONLINE: 'پرداخت آنلاین',
  CASH: 'پرداخت در محل',
  MEMBERSHIP: 'کسر از عضویت',
  FREE: 'رایگان',
}

const RESCHEDULE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'در انتظار تایید کسب‌وکار',
  APPROVED: 'تاییدشده',
  DECLINED: 'ردشده',
  REJECTED: 'ردشده',
}

function getBookingStatusMeta(status: string): {
  label: string
  textClass: string
  boxClass: string
  kind: 'confirmed' | 'pending' | 'cancelled'
} {
  if (status === 'confirmed') {
    return {
      label: 'تاییدشده',
      textClass: 'text-emerald-700',
      boxClass: 'border-emerald-200 bg-emerald-50/70',
      kind: 'confirmed',
    }
  }
  if (status === 'completed') {
    return {
      label: 'انجام‌شده',
      textClass: 'text-sky-700',
      boxClass: 'border-sky-200 bg-sky-50/70',
      kind: 'confirmed',
    }
  }
  if (status === 'no_show') {
    return {
      label: 'عدم حضور',
      textClass: 'text-slate-700',
      boxClass: 'border-slate-300 bg-slate-100',
      kind: 'cancelled',
    }
  }
  if (status === 'pending' || status === 'PENDING_APPROVAL') {
    return {
      label: 'در انتظار تایید کسب‌وکار',
      textClass: 'text-amber-800',
      boxClass: 'border-amber-200 bg-amber-50/70',
      kind: 'pending',
    }
  }
  if (status === 'rejected') {
    return {
      label: 'ردشده توسط کسب‌وکار',
      textClass: 'text-red-700',
      boxClass: 'border-red-200 bg-red-50/70',
      kind: 'cancelled',
    }
  }
  return {
    label: 'لغوشده',
    textClass: 'text-red-700',
    boxClass: 'border-red-200 bg-red-50/70',
    kind: 'cancelled',
  }
}

export default function CustomerBookingsPage() {
  const [bookings, setBookings] = useState<AccountBookingItem[]>([])
  const [customer, setCustomer] = useState<CustomerProfileSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [unauthorized, setUnauthorized] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [filterTab, setFilterTab] = useState<BookingFilterTab>('all')
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const [rescheduleTargetId, setRescheduleTargetId] = useState<string | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState<Date | null>(null)
  const [rescheduleTime, setRescheduleTime] = useState('11:00')
  const [rescheduleReason, setRescheduleReason] = useState('')
  const [submittingReschedule, setSubmittingReschedule] = useState(false)

  const loadBookings = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/account/bookings', {
        credentials: 'include',
        cache: 'no-store',
      })
      if (res.status === 401) {
        setUnauthorized(true)
        setBookings([])
        setCustomer(null)
        return
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'خطا در دریافت لیست نوبت‌ها.')
        return
      }
      setUnauthorized(false)
      setError(null)
      setBookings(Array.isArray(data.bookings) ? data.bookings : [])
      setCustomer(data.customer || null)
    } catch {
      setError('خطا در برقراری ارتباط با سرور.')
    }
  }, [])

  useEffect(() => {
    loadBookings().finally(() => setLoading(false))
  }, [loadBookings])

  const counts = useMemo(() => {
    const now = Date.now()
    let upcoming = 0
    let pending = 0
    let closed = 0
    for (const b of bookings) {
      const isPending = b.status === 'pending' || b.status === 'PENDING_APPROVAL'
      const isClosed =
        b.status === 'cancelled' ||
        b.status === 'rejected' ||
        b.status === 'completed' ||
        b.status === 'no_show' ||
        new Date(b.endTime).getTime() < now
      if (isPending) pending += 1
      if (isClosed) closed += 1
      else upcoming += 1
    }
    return { all: bookings.length, upcoming, pending, closed }
  }, [bookings])

  const filteredBookings = useMemo(() => {
    const now = Date.now()
    if (filterTab === 'all') return bookings
    if (filterTab === 'pending') {
      return bookings.filter((b) => b.status === 'pending' || b.status === 'PENDING_APPROVAL')
    }
    if (filterTab === 'closed') {
      return bookings.filter(
        (b) =>
          b.status === 'cancelled' ||
          b.status === 'rejected' ||
          b.status === 'completed' ||
          b.status === 'no_show' ||
          new Date(b.endTime).getTime() < now,
      )
    }
    return bookings.filter(
      (b) =>
        b.status !== 'cancelled' &&
        b.status !== 'rejected' &&
        b.status !== 'completed' &&
        b.status !== 'no_show' &&
        new Date(b.endTime).getTime() >= now,
    )
  }, [bookings, filterTab])

  const handleCancelBooking = async (bookingId: string) => {
    setCancellingId(bookingId)
    setNotice(null)
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'لغو نوبت انجام نشد.' })
        return
      }
      setConfirmCancelId(null)
      setNotice({ type: 'success', text: 'نوبت شما با موفقیت لغو شد.' })
      await loadBookings()
    } catch {
      setNotice({ type: 'error', text: 'خطا در ارسال درخواست لغو نوبت.' })
    } finally {
      setCancellingId(null)
    }
  }

  const openRescheduleForm = (item: AccountBookingItem) => {
    if (rescheduleTargetId === item.id) {
      setRescheduleTargetId(null)
      return
    }
    setConfirmCancelId(null)
    setRescheduleTargetId(item.id)
    setRescheduleDate(new Date(item.startTime))
    setRescheduleTime(item.timeLabel || '11:00')
    setRescheduleReason('')
  }

  const handleRescheduleSubmit = async (e: React.FormEvent, item: AccountBookingItem) => {
    e.preventDefault()
    if (!rescheduleDate || submittingReschedule) return
    setSubmittingReschedule(true)
    setNotice(null)
    try {
      const isoDate = formatIsoDateLocal(rescheduleDate)
      const [hh = '11', mm = '00'] = rescheduleTime.split(':')
      const proposedIso = new Date(`${isoDate}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:00+03:30`).toISOString()

      const res = await fetch('/api/v1/reschedule-requests', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: item.id,
          proposedStartTime: proposedIso,
          reason: rescheduleReason.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'ثبت درخواست تغییر زمان ناموفق بود.' })
        return
      }
      setRescheduleTargetId(null)
      setRescheduleReason('')
      setNotice({
        type: 'success',
        text: 'درخواست تغییر زمان نوبت برای کسب‌وکار ارسال شد.',
      })
      await loadBookings()
    } catch {
      setNotice({ type: 'error', text: 'خطا در ارسال درخواست تغییر زمان.' })
    } finally {
      setSubmittingReschedule(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900" data-testid="account-bookings-root">
      {/* 3-Zone Header: Wordmark | Navigation | Business CTA */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold text-slate-900">
              time-table<span className="text-primary">.ir</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <Link href="/" className="transition hover:text-slate-900">
              جستجوی مراکز
            </Link>
            <Link href="/account" className="font-semibold text-primary">
              نوبت‌های من
            </Link>
            <Link href="/account/inbox" className="transition hover:text-slate-900">
              پیام‌های من
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <Link
              href="/account/inbox"
              className="text-xs font-medium text-slate-600 transition hover:text-slate-900 md:hidden"
            >
              پیام‌ها
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:text-sm"
            >
              پنل کسب‌وکار
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {loading ? (
          <div
            className="surface p-10 text-center text-sm text-slate-500"
            data-testid="account-bookings-loading"
          >
            در حال بارگذاری نوبت‌های شما...
          </div>
        ) : unauthorized ? (
          <section
            className="surface mx-auto max-w-lg p-8 text-center"
            data-testid="account-auth-required"
          >
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Calendar className="h-7 w-7" aria-hidden />
            </div>
            <h1 className="mt-5 text-xl font-bold text-slate-900">
              برای مشاهدهٔ نوبت‌های خود وارد شوید
            </h1>
            <p className="mt-2.5 text-sm leading-7 text-slate-600">
              پس از ورود با شماره همراه، تمام نوبت‌هایی که در مراکز مختلف با این شماره ثبت
              کرده‌اید نمایش داده می‌شوند و می‌توانید آن‌ها را مدیریت یا لغو کنید.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth?next=/account"
                data-testid="account-login-cta"
                className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl bg-primary px-6 text-sm font-semibold text-white transition hover:bg-primary/90"
              >
                ورود با شماره همراه
              </Link>
              <Link
                href="/"
                className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                مشاهدهٔ کسب‌وکارها
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-6" data-testid="account-bookings-page">
            {/* Page Heading & Customer Summary */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-primary">حساب کاربری مشتری</p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900">نوبت‌های من</h1>
                {customer ? (
                  <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-600 tabular-nums">
                    <Phone className="h-4 w-4 text-slate-400" aria-hidden />
                    <span dir="ltr">{toPersianDigits(customer.phoneNumber)}</span>
                    {customer.name ? <span>· {customer.name}</span> : null}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/account/inbox"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
                >
                  <MessageSquareText className="h-4 w-4 text-primary" aria-hidden />
                  پیام‌های من
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:bg-primary/90 sm:text-sm"
                >
                  رزرو نوبت جدید
                </Link>
              </div>
            </div>

            {error ? (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            ) : null}

            {notice ? (
              <div
                data-testid="account-action-notice"
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
                  notice.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {notice.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
                )}
                <span>{notice.text}</span>
              </div>
            ) : null}

            {/* Filter Tabs */}
            <div
              className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
              role="tablist"
              aria-label="فیلتر وضعیت نوبت‌ها"
            >
              {(
                [
                  { id: 'all', label: 'همه', count: counts.all },
                  { id: 'upcoming', label: 'پیش‌رو', count: counts.upcoming },
                  { id: 'pending', label: 'در انتظار تایید', count: counts.pending },
                  { id: 'closed', label: 'لغو و گذشته', count: counts.closed },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterTab(tab.id)}
                    data-testid={`account-tab-${tab.id}`}
                    className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="tabular-nums opacity-80">
                      ({toPersianDigits(String(tab.count))})
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Bookings List */}
            {filteredBookings.length === 0 ? (
              <div
                className="surface p-10 text-center"
                data-testid="account-bookings-empty"
              >
                <Calendar className="mx-auto h-10 w-10 text-slate-300" aria-hidden />
                <h2 className="mt-4 text-base font-bold text-slate-900">
                  {bookings.length === 0
                    ? 'هنوز نوبتی برای شما ثبت نشده است'
                    : 'نوبتی در این بخش یافت نشد'}
                </h2>
                <p className="mt-1.5 text-sm text-slate-500">
                  {bookings.length === 0
                    ? 'می‌توانید از فهرست کسب‌وکارها و متخصصان، خدمات مورد نظر خود را انتخاب و رزرو کنید.'
                    : 'برای مشاهدهٔ سایر نوبت‌ها، فیلتر دیگری را انتخاب کنید.'}
                </p>
                {bookings.length === 0 ? (
                  <Link
                    href="/"
                    className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white transition hover:bg-primary/90"
                  >
                    مشاهدهٔ کسب‌وکارها و رزرو نوبت
                  </Link>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4" data-testid="account-booking-list">
                {filteredBookings.map((item) => {
                  const statusMeta = getBookingStatusMeta(item.status)
                  const isTerminal =
                    item.status === 'cancelled' ||
                    item.status === 'rejected' ||
                    item.status === 'completed' ||
                    item.status === 'no_show'
                  const meetingHref = safeMeetingHref(item.meetingUrl)
                  const amountText =
                    item.netAmountToman > 0
                      ? `${toPersianDigits(
                          new Intl.NumberFormat('fa-IR').format(item.netAmountToman),
                        )} تومان`
                      : 'رایگان'
                  const paymentLabel =
                    PAYMENT_METHOD_LABELS[item.paymentMethod] || item.paymentMethod

                  return (
                    <article
                      key={item.id}
                      data-testid={`account-booking-card-${item.id}`}
                      className="surface overflow-hidden p-5 transition hover:border-slate-300"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                            <Store className="h-3.5 w-3.5 text-primary" aria-hidden />
                            {item.businessSlug ? (
                              <Link
                                href={`/${item.businessSlug}`}
                                className="font-semibold text-primary hover:underline"
                              >
                                {item.businessName}
                              </Link>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {item.businessName}
                              </span>
                            )}
                          </div>
                          <h2 className="text-lg font-bold text-slate-900">
                            {item.eventTitle}
                          </h2>
                        </div>

                        <div
                          data-testid={`account-booking-status-${item.id}`}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${statusMeta.boxClass} ${statusMeta.textClass}`}
                        >
                          {statusMeta.kind === 'confirmed' ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                          ) : statusMeta.kind === 'pending' ? (
                            <Clock className="h-3.5 w-3.5" aria-hidden />
                          ) : (
                            <XCircle className="h-3.5 w-3.5" aria-hidden />
                          )}
                          <span>{statusMeta.label}</span>
                        </div>
                      </div>

                      {/* Structured Info Grid */}
                      <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="flex items-center gap-2">
                          <CalendarClock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                          <div>
                            <dt className="text-slate-400">تاریخ و ساعت</dt>
                            <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                              {item.jalaliDate} — {toPersianDigits(item.timeLabel)}
                            </dd>
                          </div>
                        </div>

                        {item.branchName ? (
                          <div className="flex items-center gap-2">
                            <MapPin className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                            <div>
                              <dt className="text-slate-400">شعبه</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900">
                                {item.branchName}
                                {item.branchCity ? ` (${item.branchCity})` : ''}
                              </dd>
                            </div>
                          </div>
                        ) : null}

                        {item.staffName ? (
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                            <div>
                              <dt className="text-slate-400">متخصص</dt>
                              <dd className="mt-0.5 font-semibold text-slate-900">
                                {item.staffName}
                              </dd>
                            </div>
                          </div>
                        ) : null}

                        <div className="flex items-center gap-2">
                          <Wallet className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                          <div>
                            <dt className="text-slate-400">مبلغ و پرداخت</dt>
                            <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                              {amountText} · {paymentLabel}
                            </dd>
                          </div>
                        </div>
                      </dl>

                      {meetingHref && !isTerminal ? (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
                          <span className="font-semibold">لینک جلسه آنلاین آماده است</span>
                          <a
                            href={meetingHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-sky-700 hover:underline"
                          >
                            ورود به جلسه
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                          </a>
                        </div>
                      ) : null}

                      {item.rejectionReason ? (
                        <div className="mt-3 rounded-xl border border-red-200 bg-red-50/60 px-3.5 py-2 text-xs text-red-800">
                          <span className="font-semibold">توضیح: </span>
                          {item.rejectionReason}
                        </div>
                      ) : null}

                      {item.rescheduleRequests.length > 0 ? (
                        <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                          <p className="font-semibold text-slate-800">
                            درخواست‌های تغییر زمان:
                          </p>
                          {item.rescheduleRequests.map((reqItem) => (
                            <div
                              key={reqItem.id}
                              className="flex flex-wrap items-center justify-between gap-2 tabular-nums"
                            >
                              <span>
                                زمان پیشنهادی: {reqItem.proposedJalaliDate} ساعت{' '}
                                {toPersianDigits(reqItem.proposedTimeLabel)}
                                {reqItem.reason ? ` (${reqItem.reason})` : ''}
                              </span>
                              <span className="font-semibold text-slate-900">
                                {RESCHEDULE_STATUS_LABELS[reqItem.status] || reqItem.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {/* Actions Row */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          {!isTerminal ? (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openRescheduleForm(item)}
                                data-testid={`account-reschedule-btn-${item.id}`}
                              >
                                <CalendarClock className="me-1.5 h-3.5 w-3.5" aria-hidden />
                                تغییر زمان
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setRescheduleTargetId(null)
                                  setConfirmCancelId((curr) =>
                                    curr === item.id ? null : item.id,
                                  )
                                }}
                                data-testid={`account-cancel-btn-${item.id}`}
                                className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                              >
                                <XCircle className="me-1.5 h-3.5 w-3.5" aria-hidden />
                                لغو نوبت
                              </Button>
                            </>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                          <Link
                            href="/account/inbox"
                            className="inline-flex items-center gap-1 text-slate-600 transition hover:text-primary"
                          >
                            <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
                            گفتگو با مرکز
                          </Link>
                          {item.businessSlug ? (
                            <Link
                              href={`/${item.businessSlug}`}
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              صفحهٔ کسب‌وکار
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                            </Link>
                          ) : null}
                        </div>
                      </div>

                      {/* Inline Cancel Confirmation */}
                      {confirmCancelId === item.id ? (
                        <div
                          className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs"
                          data-testid={`account-cancel-confirm-box-${item.id}`}
                        >
                          <span className="font-medium text-red-900">
                            آیا از لغو این نوبت اطمینان دارید؟
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={cancellingId === item.id}
                              onClick={() => handleCancelBooking(item.id)}
                              data-testid={`account-confirm-cancel-${item.id}`}
                              className="bg-red-600 text-white hover:bg-red-700"
                            >
                              {cancellingId === item.id ? 'در حال لغو...' : 'تایید لغو نوبت'}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setConfirmCancelId(null)}
                            >
                              انصراف
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {/* Inline Reschedule Request Form */}
                      {rescheduleTargetId === item.id ? (
                        <form
                          onSubmit={(e) => handleRescheduleSubmit(e, item)}
                          className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                          data-testid={`account-reschedule-form-${item.id}`}
                        >
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-bold text-slate-900">
                              درخواست تغییر زمان نوبت
                            </p>
                            <button
                              type="button"
                              onClick={() => setRescheduleTargetId(null)}
                              className="text-xs text-slate-500 hover:text-slate-800"
                            >
                              بستن
                            </button>
                          </div>

                          <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
                            <JalaliDatePicker
                              value={rescheduleDate}
                              onChange={setRescheduleDate}
                              minDate={new Date()}
                            />

                            <div className="space-y-3">
                              <div>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  ساعت پیشنهادی
                                </label>
                                <input
                                  type="time"
                                  dir="ltr"
                                  value={rescheduleTime}
                                  onChange={(e) => setRescheduleTime(e.target.value)}
                                  required
                                  className="field"
                                  data-testid={`account-reschedule-time-${item.id}`}
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-xs font-medium text-slate-700">
                                  علت تغییر زمان (اختیاری)
                                </label>
                                <textarea
                                  rows={3}
                                  value={rescheduleReason}
                                  onChange={(e) => setRescheduleReason(e.target.value)}
                                  placeholder="مثال: تداخل با جلسه کاری"
                                  className="field resize-none"
                                  data-testid={`account-reschedule-reason-${item.id}`}
                                />
                              </div>

                              <Button
                                type="submit"
                                disabled={!rescheduleDate || submittingReschedule}
                                data-testid={`account-reschedule-submit-${item.id}`}
                                className="w-full"
                              >
                                {submittingReschedule
                                  ? 'در حال ارسال...'
                                  : 'ارسال درخواست تغییر زمان'}
                              </Button>
                            </div>
                          </div>
                        </form>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
