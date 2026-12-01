// src/app/book/[demo]/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Calendar, Check, ChevronLeft, Clock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import {
  formatIsoDateLocal,
  formatJalali,
  jalaliMonthName,
  toJalaliDisplay,
  toPersianDigits,
} from '@/lib/jalali/adapter'

interface PublicService {
  id: string
  title: string
  titleFa: string
  durationMinutes: number
  priceLabel?: string
}

interface ComputedSlot {
  startTime: string
  endTime: string
  label: string
}

const DEFAULT_EVENTS: PublicService[] = [
  {
    id: 'consultation',
    title: 'Consultation',
    titleFa: 'مشاوره',
    durationMinutes: 30,
    priceLabel: '۰ تومان',
  },
  {
    id: 'followup',
    title: 'Follow-up',
    titleFa: 'پیگیری',
    durationMinutes: 15,
    priceLabel: '۰ تومان',
  },
]

const STEP_LABELS = ['انتخاب خدمت', 'تاریخ و زمان', 'اطلاعات شما']

function formatTehranTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

export default function BookingPage({
  params,
}: Readonly<{ params: { demo: string } }>) {
  const slug = params?.demo || 'demo'
  const [host, setHost] = useState({
    id: 'demo-host',
    name: 'میزبان نمونه',
    title: 'صفحهٔ رزرو اختصاصی',
  })
  const [events, setEvents] = useState<PublicService[]>(DEFAULT_EVENTS)

  const [step, setStep] = useState<'event' | 'date' | 'attendee' | 'confirm'>('event')
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [slots, setSlots] = useState<ComputedSlot[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState<ComputedSlot | null>(null)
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
    timeLabel?: string
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetch(`/api/v1/public/hosts/${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return
        if (data.host) {
          setHost({
            id: data.host.id,
            name: data.host.name,
            title: data.host.title,
          })
        }
        if (Array.isArray(data.services) && data.services.length > 0) {
          setEvents(data.services)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug])

  useEffect(() => {
    if (!selectedEvent || !selectedDate) {
      setSlots([])
      return
    }

    let active = true
    setSlotsLoading(true)
    setSelectedSlot(null)
    setError(null)

    const dateIso = formatIsoDateLocal(selectedDate)
    fetch(
      `/api/v1/public/slots?eventTypeId=${encodeURIComponent(selectedEvent)}&date=${encodeURIComponent(dateIso)}&hostId=${encodeURIComponent(host.id)}`,
    )
      .then((res) => res.json())
      .then((data) => {
        if (!active) return
        setSlots(Array.isArray(data.slots) ? data.slots : [])
      })
      .catch(() => {
        if (active) setSlots([])
      })
      .finally(() => {
        if (active) setSlotsLoading(false)
      })

    return () => {
      active = false
    }
  }, [selectedEvent, selectedDate, host.id])

  const handleSelectEvent = (id: string) => {
    setSelectedEvent(id)
    setSelectedDate(null)
    setSelectedSlot(null)
    setSlots([])
    setError(null)
    setStep('date')
  }

  const handleContinue = () => {
    if (!selectedDate || !selectedSlot) return
    setStep('attendee')
  }

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    if (!selectedEvent || !selectedSlot || !attendeeName || !attendeePhone) {
      setLoading(false)
      setError('لطفاً تمام فیلدها را پر کنید.')
      return
    }

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventTypeId: selectedEvent,
          attendeeName,
          attendeePhone,
          startTime: selectedSlot.startTime,
          endTime: selectedSlot.endTime,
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
    setSelectedSlot(null)
    setSlots([])
    setAttendeeName('')
    setAttendeePhone('')
    setBooking(null)
    setError(null)
  }

  const event = events.find((e) => e.id === selectedEvent)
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
                {host.name.slice(0, 1)}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">{host.name}</p>
                <p className="text-xs text-slate-500">{host.title}</p>
              </div>
            </div>

            <div className="mt-6 space-y-1.5 text-sm">
              <p className="flex items-center gap-2 font-medium text-slate-800">
                <Clock className="h-4 w-4 text-slate-400" aria-hidden />
                {event
                  ? `${toPersianDigits(String(event.durationMinutes))} دقیقه · ${event.titleFa}`
                  : 'انتخاب خدمت'}
              </p>
              <p className="flex items-center gap-2 text-slate-500">
                <Calendar className="h-4 w-4 text-slate-400" aria-hidden />
                {jalaliDisplay
                  ? selectedSlot
                    ? `${jalaliDisplay} · ساعت ${toPersianDigits(selectedSlot.label)}`
                    : jalaliDisplay
                  : 'تاریخ هنوز انتخاب نشده'}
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
                  {events.map((ev) => (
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
                            <Calendar className="h-5 w-5" aria-hidden />
                          </span>
                          <span>
                            <span
                              className="block text-sm font-semibold text-slate-900"
                              data-testid="event-item-title"
                            >
                              {ev.titleFa}
                            </span>
                            <span className="mt-0.5 block text-xs font-normal text-slate-500">
                              {toPersianDigits(String(ev.durationMinutes))} دقیقه
                            </span>
                          </span>
                        </span>
                        <ChevronLeft className="h-4 w-4 text-slate-400" aria-hidden />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 'date' && (
              <div className="mt-6" data-testid="date-selection">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2
                      className="text-lg font-semibold text-slate-900"
                      data-testid="date-title"
                    >
                      انتخاب تاریخ و زمان
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      روز مورد نظر را از تقویم شمسی انتخاب کنید و ساعت خالی را برگزینید.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep('event')}
                  >
                    بازگشت
                  </Button>
                </div>

                <div className="mt-5">
                  <JalaliDatePicker
                    data-testid="booking-jalali-picker"
                    value={selectedDate}
                    onChange={setSelectedDate}
                  />
                </div>

                {selectedDate && (
                  <div className="mt-5" data-testid="time-slots-section">
                    <p className="mb-2.5 text-sm font-semibold text-slate-800">
                      ساعت‌های آزاد (به وقت تهران)
                    </p>
                    {slotsLoading ? (
                      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-500">
                        در حال بررسی زمان‌های خالی...
                      </p>
                    ) : slots.length === 0 ? (
                      <p
                        data-testid="no-slots-message"
                        className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800"
                      >
                        در این تاریخ زمان خالی وجود ندارد. لطفاً روز دیگری را انتخاب کنید.
                      </p>
                    ) : (
                      <div
                        className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                        data-testid="slots-grid"
                      >
                        {slots.map((slot) => {
                          const active = selectedSlot?.startTime === slot.startTime
                          return (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() => setSelectedSlot(slot)}
                              data-testid="slot-option"
                              aria-pressed={active}
                              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                                active
                                  ? 'border-primary bg-primary text-white shadow-sm'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-primary/40 hover:bg-slate-50'
                              }`}
                            >
                              {toPersianDigits(slot.label)}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}

                <Button
                  onClick={handleContinue}
                  disabled={!selectedDate || !selectedSlot}
                  data-testid="continue-to-attendee"
                  className="mt-5 w-full"
                >
                  ادامه
                </Button>
              </div>
            )}

            {step === 'attendee' && (
              <div className="mt-6" data-testid="attendee-selection">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2
                      className="text-lg font-semibold text-slate-900"
                      data-testid="attendee-title"
                    >
                      اطلاعات مشترک
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      نام و شماره همراه خود را وارد کنید تا نوبت به نام شما ثبت شود.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep('date')}
                  >
                    بازگشت
                  </Button>
                </div>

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
                  <Check className="h-6 w-6" aria-hidden />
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
                      {toPersianDigits(
                        booking.timeLabel ||
                          selectedSlot?.label ||
                          formatTehranTime(booking.startTime),
                      )}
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
