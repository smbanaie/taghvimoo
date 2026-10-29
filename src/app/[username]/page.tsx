// src/app/[username]/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { formatJalali, toJalaliDisplay } from '@/lib/jalali/adapter'

const HOST = {
  name: 'دکتر احمد احمدی',
  title: 'متخصص مشاوره',
  bio: 'متخصص مشاوره با بیش از ۱۰ سال تجربه در teamedاری های شخصی وozof troubleshooting.',
}

const EVENT_TYPES = [
  { id: 'consultation', titleFa: 'مشاوره اولیه', duration: 30, price: '۰ تومان' },
  { id: 'followup', titleFa: 'جلسه پیگیری', duration: 15, price: '۰ تومان' },
]

export default function PublicBookingPage({
  params,
}: Readonly<{ params: { username: string } }>) {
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

  const event = EVENT_TYPES.find((e) => e.id === selectedEvent)
  const jalaliDisplay = selectedDate ? formatJalali(toJalaliDisplay(selectedDate)) : null

  return (
    <div className="max-w-2xl mx-auto p-6 text-right" data-testid="public-booking-page">
      {step === 'confirm' && booking ? (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">رزرو با موفقیت انجام شد ✅</h1>
          <div className="bg-muted p-4 rounded mb-6">
            <p><strong>رویداد:</strong> {event?.titleFa}</p>
            <p><strong>تاریخ:</strong> {jalaliDisplay}</p>
            <p><strong>زمان:</strong> {new Date(booking.startTime).toTimeString().slice(0, 5)}</p>
            <p><strong>متقاضی:</strong> {booking.attendeeName}</p>
            <p><strong>تلفن:</strong> {booking.attendeePhone}</p>
          </div>
          <p className="text-sm text-gray-500">
            پیامک تأیید به شماره شما ارسال شد.
          </p>
          <Button onClick={handleNewBooking} className="w-full">
            رزرو جدید
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">{HOST.name}</h1>
            <p className="text-sm text-gray-500">{HOST.title}</p>
            <p className="text-gray-600 mt-2">{HOST.bio}</p>
          </div>

          {error && (
            <div
              data-testid="booking-error"
              className="p-3 rounded mb-4 bg-red-100 text-red-800 border border-red-200"
            >
              {error}
            </div>
          )}

          {step === 'event' && (
            <div data-testid="event-selection">
              <h2 className="text-xl font-semibold mb-4" data-testid="event-section-title">
                انتخاب خدمت
              </h2>
              <div className="space-y-2" data-testid="event-list">
                {EVENT_TYPES.map((ev) => (
                  <Button
                    key={ev.id}
                    variant="outline"
                    onClick={() => handleSelectEvent(ev.id)}
                    className="w-full text-right"
                    data-testid={`event-${ev.id}`}
                  >
                    <span data-testid="event-item-title">{ev.titleFa}</span>
                    <span className="ml-2 text-muted-foreground">{ev.duration} دقیقه</span>
                    <span className="ml-2 text-muted-foreground">{ev.price}</span>
                  </Button>
                ))}
              </div>
            </div>
          )}

          {step === 'date' && (
            <div data-testid="date-selection">
              <h2 className="text-xl font-semibold mb-4" data-testid="date-title">
                انتخاب تاریخ و زمان
              </h2>
              <JalaliDatePicker
                data-testid="booking-jalali-picker"
                onChange={setSelectedDate}
              />
              {selectedDate && (
                <p className="text-sm text-muted-foreground text-right mb-4">
                  {formatJalali(toJalaliDisplay(selectedDate))}
                </p>
              )}
              <Button
                onClick={handleContinue}
                disabled={!selectedDate}
                data-testid="continue-to-attendee"
                className="w-full mt-4"
              >
                ادامه
              </Button>
            </div>
          )}

          {step === 'attendee' && (
            <div data-testid="attendee-selection">
              <h2 className="text-xl font-semibold mb-4" data-testid="attendee-title">
                اطلاعات مشترک
              </h2>
              <form onSubmit={handleConfirm}>
                <div>
                  <label className="block text-sm font-medium mb-2" data-testid="name-label">
                    نام و نام خانوادگی
                  </label>
                  <input
                    type="text"
                    data-testid="attendee-name-input"
                    value={attendeeName}
                    onChange={(e) => setAttendeeName(e.target.value)}
                    placeholder="احمد احمدی"
                    className="w-full px-3 py-2 border rounded-md mb-4"
                    disabled={loading}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2" data-testid="phone-label">
                    شماره همراه
                  </label>
                  <input
                    type="tel"
                    data-testid="attendee-phone-input"
                    value={attendeePhone}
                    onChange={(e) => setAttendeePhone(e.target.value)}
                    placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                    className="w-full px-3 py-2 border rounded-md mb-4"
                    maxLength="13"
                    disabled={loading}
                  />
                </div>
                <Button
                  type="submit"
                  data-testid="confirm-booking-btn"
                  className="w-full"
                  disabled={loading}
                >
                  {loading ? 'در حال رزرو...' : 'تأیید رزرو'}
                </Button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  )
}
