// src/app/tg/page.tsx
// Telegram Mini App Booking Experience (P4-1)
'use client'

import { useCallback, useEffect, useState } from 'react'
import { CalendarCheck, CheckCircle2, Clock, Store } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatIsoDateLocal, toPersianDigits } from '@/lib/jalali/adapter'

interface MiniAppBusiness {
  id: string
  name: string
  slug: string
  city: string
  categoryNameFa: string
}

interface MiniAppService {
  id: string
  titleFa: string
  durationMinutes: number
  priceToman: number
}

interface SlotItem {
  startTime: string
  label: string
}

export default function TelegramMiniAppPage() {
  const [businesses, setBusinesses] = useState<MiniAppBusiness[]>([])
  const [selectedSlug, setSelectedSlug] = useState('')
  const [services, setServices] = useState<MiniAppService[]>([])
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [slots, setSlots] = useState<SlotItem[]>([])
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null)
  const [attendeeName, setAttendeeName] = useState('')
  const [attendeePhone, setAttendeePhone] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmedText, setConfirmedText] = useState<string | null>(null)

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const slugParam = sp.get('slug') || ''

    fetch('/api/v1/marketplace/search?limit=12', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const list: MiniAppBusiness[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (slugParam && list.some((b) => b.slug === slugParam)) {
          setSelectedSlug(slugParam)
        } else if (list.length > 0) {
          setSelectedSlug(list[0].slug)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!selectedSlug) return
    setServices([])
    setSelectedServiceId('')
    setSlots([])
    setSelectedSlot(null)

    fetch(`/api/v1/public/hosts/${encodeURIComponent(selectedSlug)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const list: MiniAppService[] = Array.isArray(data.services)
          ? data.services
          : Array.isArray(data.eventTypes)
            ? data.eventTypes
            : []
        setServices(list)
        if (list.length > 0) setSelectedServiceId(list[0].id)
      })
  }, [selectedSlug])

  useEffect(() => {
    if (!selectedServiceId || !selectedDate) {
      setSlots([])
      return
    }
    const dateStr = formatIsoDateLocal(selectedDate)
    fetch(
      `/api/v1/public/slots?eventTypeId=${encodeURIComponent(
        selectedServiceId,
      )}&date=${encodeURIComponent(dateStr)}`,
      { cache: 'no-store' },
    )
      .then((r) => r.json())
      .then((data) => {
        setSlots(Array.isArray(data.slots) ? data.slots : [])
        setSelectedSlot(null)
      })
  }, [selectedServiceId, selectedDate])

  const submitMiniAppBooking = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!selectedServiceId || !selectedSlot) return
      setSubmitting(true)
      setError(null)
      setConfirmedText(null)
      try {
        const res = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventTypeId: selectedServiceId,
            startTime: selectedSlot.startTime,
            attendeeName: attendeeName.trim(),
            attendeePhone: attendeePhone.trim(),
            paymentMethod: 'CASH',
            sourceChannel: 'TELEGRAM',
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error || 'خطا در ثبت نوبت.')
          return
        }
        setConfirmedText(
          `نوبت «${data.booking.eventTitle}» برای ${toPersianDigits(
            data.booking.jalaliDate,
          )} ساعت ${toPersianDigits(data.booking.timeLabel)} از طریق مینی‌اپ تلگرام ثبت شد.`,
        )
      } catch {
        setError('خطا در برقراری ارتباط با سرور.')
      } finally {
        setSubmitting(false)
      }
    },
    [selectedServiceId, selectedSlot, attendeeName, attendeePhone],
  )

  return (
    <div className="min-h-screen bg-[#FAFAF8] px-4 py-6 text-slate-900" data-testid="tg-mini-app">
      <div className="mx-auto max-w-md space-y-5">
        <header className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-xs font-bold text-white">
              ت
            </span>
            <div>
              <h1 className="text-sm font-bold">مینی‌اپ رزرو تلگرام</h1>
              <p className="text-[11px] text-slate-500">time-table.ir</p>
            </div>
          </div>
          <a href="/" className="text-xs font-medium text-primary hover:underline">
            نسخهٔ کامل وب
          </a>
        </header>

        {loading ? (
          <div className="surface p-6 text-center text-xs text-slate-500">
            در حال بارگذاری کسب‌وکارها...
          </div>
        ) : confirmedText ? (
          <div
            data-testid="tg-booking-confirmed"
            className="surface space-y-3 border-emerald-200 bg-emerald-50/70 p-6 text-center"
          >
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden />
            <p className="text-sm font-bold text-emerald-900">{confirmedText}</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setConfirmedText(null)
                setSelectedSlot(null)
              }}
            >
              رزرو نوبت دیگر
            </Button>
          </div>
        ) : (
          <form onSubmit={submitMiniAppBooking} className="surface space-y-4 p-5">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {error}
              </div>
            )}

            <div>
              <label className="field-label flex items-center gap-1.5">
                <Store className="h-3.5 w-3.5 text-primary" aria-hidden />
                انتخاب کسب‌وکار
              </label>
              <select
                value={selectedSlug}
                onChange={(e) => setSelectedSlug(e.target.value)}
                data-testid="tg-business-select"
                className="field"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.slug}>
                    {b.name} {b.city ? `(${b.city})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {services.length > 0 && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <CalendarCheck className="h-3.5 w-3.5 text-primary" aria-hidden />
                  انتخاب خدمت
                </label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  data-testid="tg-service-select"
                  className="field"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.titleFa} ({toPersianDigits(String(s.durationMinutes || 30))} دقیقه)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="field-label">انتخاب تاریخ شمسی</label>
              <JalaliDatePicker value={selectedDate} onChange={setSelectedDate} />
            </div>

            {selectedDate && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-primary" aria-hidden />
                  ساعت‌های آزاد
                </label>
                {slots.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 p-3 text-center text-xs text-slate-500">
                    زمانی در این روز خالی نیست.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {slots.slice(0, 12).map((slot) => (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        data-testid="tg-slot-option"
                        className={`rounded-xl border px-2 py-2 text-xs font-semibold tabular-nums transition ${
                          selectedSlot?.startTime === slot.startTime
                            ? 'border-primary bg-primary text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {toPersianDigits(slot.label)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {selectedSlot && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div>
                  <label className="field-label">نام و نام خانوادگی</label>
                  <input
                    type="text"
                    required
                    value={attendeeName}
                    onChange={(e) => setAttendeeName(e.target.value)}
                    placeholder="سارا محمدی"
                    data-testid="tg-name-input"
                    className="field"
                  />
                </div>
                <div>
                  <label className="field-label">شماره همراه</label>
                  <input
                    type="tel"
                    required
                    value={attendeePhone}
                    onChange={(e) => setAttendeePhone(e.target.value)}
                    placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                    data-testid="tg-phone-input"
                    className="field text-center"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitting}
                  data-testid="tg-submit-btn"
                >
                  {submitting ? 'در حال ثبت...' : 'تأیید رزرو در تلگرام'}
                </Button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
