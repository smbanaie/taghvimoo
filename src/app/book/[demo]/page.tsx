'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { toJalaliDisplay, formatJalali, jalaliMonthName } from '@/lib/jalali/adapter'

const EVENTS = [
  { id: 'consultation', title: 'مشاوره', titleFa: 'مشاوره', duration: '۳۰ دقیقه' },
  { id: 'followup', title: 'پیگیری', titleFa: 'پیگیری', duration: '۱۵ دقیقه' },
]

const STEP_LABELS = ['انتخاب خدمت', 'تاریخ و زمان', 'اطلاعات شما']

export default function BookingPage() {
  const [step, setStep] = useState<'event' | 'date' | 'attendee' | 'confirm'>('event')
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [attendeeName, setAttendeeName] = useState('')
  const [attendeePhone, setAttendeePhone] = useState('')
  const [booking, setBooking] = useState<{
    id: string
    eventTypeId: string
    attendeeName: string
    attendeePhone: string
    startTime: string
    endTime: string
    status: string
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSelectEvent = (id: string) => {
    setSelectedEvent(id)
    setStep('date')
  }

  const handleContinue = () => {
    if (!selectedDate) return
    setStep('attendee')
  }

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    if (!selectedEvent || !selectedDate || !attendeeName || !attendeePhone) {
      setLoading(false)
      setError('لطفاً تمام فیلدها را پر کنید.')
      return
    }

    const start = new Date(selectedDate)
    const end = new Date(start.getTime() + 30 * 60000)

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventTypeId: selectedEvent,
          attendeeName,
          attendeePhone,
          startTime: start.toISOString(),
          endTime: end.toISOString(),
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در ایجاد رزرو.')
        setLoading(false)
        return
      }

      setBooking(data.booking)
      setStep('confirm')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setLoading(false)
    }
  }

  const handleNewBooking = () => {
    setStep('event')
    setSelectedEvent(null)
    setSelectedDate(null)
    setAttendeeName('')
    setAttendeePhone('')
    setBooking(null)
    setError(null)
  }

  const event = EVENTS.find((e) => e.id === selectedEvent)
  const jalali = selectedDate ? toJalaliDisplay(selectedDate) : null
  const jalaliDisplay = jalali
    ? `${jalaliMonthName(jalali.jm)} ${formatJalali(jalali)}`
    : null
  const activeStep = step === 'event' ? 0 : step === 'date' ? 1 : 2

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900" data-testid="booking-page">
      <header className="border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>
          <span className="pill">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            رزرو آنلاین
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_32px_64px_-40px_rgba(15,23,42,0.35)] lg:grid lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          {/* Host / event sidebar */}
          <aside className="border-b border-slate-100 bg-slate-50/70 p-6 sm:p-8 lg:border-b-0 lg:border-l">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-base font-bold text-primary">
                م
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">میزبان نمونه</p>
                <p className="text-xs text-slate-500">صفحهٔ رزرو اختصاصی</p>
              </div>
            </div>

            <div className="mt-6 space-y-1.5 text-sm">
              <p className="flex items-center gap-2 font-medium text-slate-800">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  className="h-4 w-4 text-slate-400"
                  aria-hidden
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                {event ? `${event.duration} · ${event.titleFa}` : 'انتخاب خدمت'}
              </p>
              <p className="flex items-center gap-2 text-slate-500">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  className="h-4 w-4 text-slate-400"
                  aria-hidden
                >
                  <rect x="3" y="5" width="18" height="16" rx="3" />
                  <path d="M8 3v4M16 3v4M3 10h18" />
                </svg>
                {jalaliDisplay ?? 'تاریخ هنوز انتخاب نشده'}
              </p>
            </div>

            <ol className="mt-8 hidden space-y-3 border-t border-slate-200/70 pt-6 text-xs lg:block">
              {STEP_LABELS.map((label, index) => (
                <li key={label} className="flex items-center gap-2.5">
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${
                      index < activeStep
                        ? 'bg-primary text-white'
                        : index === activeStep
                          ? 'bg-primary/10 text-primary ring-1 ring-primary/20'
                          : 'bg-white text-slate-400 ring-1 ring-slate-200'
                    }`}
                  >
                    {index < activeStep ? '✓' : index + 1}
                  </span>
                  <span
                    className={
                      index === activeStep
                        ? 'font-semibold text-slate-900'
                        : 'text-slate-500'
                    }
                  >
                    {label}
                  </span>
                </li>
              ))}
            </ol>

            <p className="mt-8 hidden rounded-xl bg-white p-4 text-[11px] leading-6 text-slate-500 ring-1 ring-slate-200/70 lg:block">
              پس از ثبت، پیامک تأیید برای شما ارسال می‌شود. زمان‌ها به وقت تهران
              نمایش داده می‌شوند.
            </p>
          </aside>

          {/* Step content */}
          <section className="p-6 sm:p-8">
            <h1 className="text-2xl font-bold" data-testid="booking-title">
              رزرو نوبت
            </h1>

            {error && (
              <div
                data-testid="booking-error"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            {step === 'event' && (
              <div className="mt-6" data-testid="event-selection">
                <h2
                  className="text-lg font-semibold text-slate-900"
                  data-testid="event-section-title"
                >
                  انتخاب خدمت
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  یکی از خدمت‌های زیر را برای رزرو انتخاب کنید.
                </p>

                <div className="mt-5 space-y-3" data-testid="event-list">
                  {EVENTS.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => handleSelectEvent(ev.id)}
                      className="flex w-full items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-right transition hover:border-primary/40 hover:bg-slate-50/70 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                      data-testid={`event-${ev.id}`}
                    >
                      <span className="flex w-full items-center justify-between gap-4">
                        <span className="flex items-center gap-3">
                          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              className="h-5 w-5"
                              aria-hidden
                            >
                              <rect x="3" y="5" width="18" height="16" rx="3" />
                              <path d="M8 3v4M16 3v4M3 10h18" />
                            </svg>
                          </span>
                          <span>
                            <span
                              className="block text-sm font-semibold text-slate-900"
                              data-testid="event-item-title"
                            >
                              {ev.titleFa}
                            </span>
                            <span className="mt-0.5 block text-xs font-normal text-slate-500">
                              {ev.duration}
                            </span>
                          </span>
                        </span>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="h-4 w-4 rotate-180 text-slate-400"
                          aria-hidden
                        >
                          <path d="M9 6l6 6-6 6" />
                        </svg>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 'date' && (
              <div className="mt-6" data-testid="date-selection">
                <h2
                  className="text-lg font-semibold text-slate-900"
                  data-testid="date-title"
                >
                  انتخاب تاریخ و زمان
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  روز مورد نظر را از تقویم شمسی انتخاب کنید.
                </p>

                <div className="mt-5">
                  <JalaliDatePicker
                    data-testid="booking-jalali-picker"
                    onChange={setSelectedDate}
                  />
                </div>

                <Button
                  onClick={handleContinue}
                  disabled={!selectedDate}
                  data-testid="continue-to-attendee"
                  className="mt-5 w-full"
                >
                  ادامه
                </Button>
              </div>
            )}

            {step === 'attendee' && (
              <div className="mt-6" data-testid="attendee-selection">
                <h2
                  className="text-lg font-semibold text-slate-900"
                  data-testid="attendee-title"
                >
                  اطلاعات مشترک
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  نام و شماره همراه خود را وارد کنید تا نوبت به نام شما ثبت شود.
                </p>

                <form onSubmit={handleConfirm} className="mt-5 space-y-4">
                  <div>
                    <label className="field-label" data-testid="name-label">
                      نام و نام خانوادگی
                    </label>
                    <input
                      type="text"
                      data-testid="attendee-name-input"
                      value={attendeeName}
                      onChange={(e) => setAttendeeName(e.target.value)}
                      placeholder="احمد احمدی"
                      className="field"
                      disabled={loading}
                    />
                  </div>
                  <div>
                    <label className="field-label" data-testid="phone-label">
                      شماره همراه
                    </label>
                    <input
                      type="tel"
                      data-testid="attendee-phone-input"
                      value={attendeePhone}
                      onChange={(e) => setAttendeePhone(e.target.value)}
                      placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                      className="field text-right"
                      maxLength={13}
                      disabled={loading}
                    />
                  </div>
                  <Button
                    type="submit"
                    data-testid="confirm-booking-btn"
                    className="w-full"
                    size="lg"
                    disabled={loading}
                  >
                    {loading ? 'در حال رزرو...' : 'تأیید رزرو'}
                  </Button>
                </form>
              </div>
            )}

            {step === 'confirm' && booking && (
              <div className="mt-6" data-testid="confirmation">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-6 w-6"
                    aria-hidden
                  >
                    <path d="m5 12 4.5 4.5L19 7" />
                  </svg>
                </span>
                <h2
                  className="mt-4 text-xl font-bold text-slate-900"
                  data-testid="confirm-title"
                >
                  تأیید رزرو
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  نوبت شما ثبت شد و پیامک تأیید ارسال می‌شود.
                </p>

                <div
                  className="mt-5 space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-5 text-sm"
                  data-testid="booking-summary"
                >
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">خدمت</span>
                    <span className="font-medium text-slate-900">{event?.titleFa}</span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">تاریخ</span>
                    <span className="font-medium text-slate-900">{jalaliDisplay}</span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">زمان</span>
                    <span className="font-medium text-slate-900">
                      {new Date(booking.startTime).toTimeString().slice(0, 5)}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">متقاضی</span>
                    <span className="font-medium text-slate-900">
                      {booking.attendeeName}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">تلفن</span>
                    <span className="font-medium text-slate-900">
                      {booking.attendeePhone}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">وضعیت</span>
                    <span className="status-pill bg-emerald-50 text-emerald-700">
                      تأیید شده
                    </span>
                  </p>
                </div>

                <Button
                  onClick={handleNewBooking}
                  data-testid="create-new-booking"
                  className="mt-5 w-full"
                  variant="outline"
                >
                  رزرو جدید
                </Button>
              </div>
            )}
          </section>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          قدرت‌گرفته از time-table.ir — زمان‌بندی ساده برای فارسی‌زبان‌ها
        </p>
      </main>
    </div>
  )
}
