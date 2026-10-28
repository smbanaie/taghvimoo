'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'

export default function BookingPage() {
  const [step, setStep] = useState<'event' | 'date' | 'attendee' | 'confirm'>('event')
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [attendeeName, setAttendeeName] = useState('')
  const [attendeePhone, setAttendeePhone] = useState('')

  const events = [
    { id: 'consultation', title: 'مشاوره', duration: '۳۰ دقیقه', price: '۰ تومان' },
    { id: 'followup', title: 'پیگیری', duration: '۱۵ دقیقه', price: '۰ تومان' },
  ]

  return (
    <div className="max-w-2xl mx-auto p-6 text-right" data-testid="booking-page">
      <h1 className="text-2xl font-bold mb-6" data-testid="booking-title">
        رزرو نوبت
      </h1>

      {step === 'event' && (
        <div data-testid="event-selection">
          <h2 className="text-xl font-semibold mb-4" data-testid="event-section-title">
            انتخاب خدمت
          </h2>
          <div className="space-y-2" data-testid="event-list">
            {events.map((ev) => (
              <Button
                key={ev.id}
                variant="outline"
                onClick={() => {
                  setSelectedEvent(ev.id)
                  setStep('date')
                }}
                className="w-full text-right"
                data-testid={`event-${ev.id}`}
              >
                <span data-testid="event-item-title">{ev.title}</span>
                <span className="ml-2 text-muted-foreground">{ev.duration}</span>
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
            onChange={(d) => setSelectedDate(d)}
          />
          <Button
            onClick={() => setStep('attendee')}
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
          <form onSubmit={(e) => e.preventDefault()}>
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
            />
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
              maxLength="11"
            />
            <Button
              onClick={() => setStep('confirm')}
              disabled={!attendeeName || !attendeePhone}
              data-testid="confirm-booking-btn"
              className="w-full"
            >
            تأیید رزرو
            </Button>
          </form>
        </div>
      )}

      {step === 'confirm' && (
        <div data-testid="confirmation">
          <h2 className="text-xl font-semibold mb-4" data-testid="confirm-title">
            تأیید رزرو
          </h2>
          <div className="bg-muted p-4 rounded mb-4" data-testid="booking-summary">
            <p><strong>خدمت:</strong> {selectedEvent}</p>
            <p><strong>تاریخ:</strong> {selectedDate?.toDateString()}</p>
            <p><strong>attendee:</strong> {attendeeName}</p>
            <p><strong>phone:</strong> {attendeePhone}</p>
          </div>
          <Button
            onClick={() => {
              setStep('event')
              setSelectedEvent(null)
              setSelectedDate(null)
              setAttendeeName('')
              setAttendeePhone('')
            }}
            data-testid="create-new-booking"
            className="w-full"
          >
            رزرو جدید
          </Button>
        </div>
      )}
    </div>
  )
}
