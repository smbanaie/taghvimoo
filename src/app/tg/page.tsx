// src/app/tg/page.tsx
// Telegram Mini App Booking Experience (P4-1)
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  Store,
  UserRound,
} from 'lucide-react'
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

interface MiniAppHost {
  id: string
  slug: string
  name: string
  requiresPasscode?: boolean
  allowCashPayment?: boolean
  allowOnlinePayment?: boolean
}

interface MiniAppBranch {
  id: string
  name: string
  city?: string
}

interface MiniAppStaff {
  id: string
  displayName: string
  specialtyTitle?: string | null
  branchId?: string | null
}

interface MiniAppIntakeField {
  id?: string
  key: string
  labelFa: string
  fieldType: 'TEXT' | 'TEXTAREA' | 'SELECT' | 'NUMBER' | 'CHECKBOX'
  options?: string[]
  isRequired: boolean
}

interface MiniAppService {
  id: string
  titleFa: string
  durationMinutes: number
  priceToman: number
  branchId?: string | null
  staffMemberIds?: string[]
  allowCash?: boolean
  allowOnline?: boolean
  depositPercent?: number
  intakeFields?: MiniAppIntakeField[]
}

interface SlotItem {
  startTime: string
  label: string
}

function formatToman(amount: number): string {
  if (!amount || amount <= 0) return 'رایگان'
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(amount)))} تومان`
}

function safePaymentHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('/')) return trimmed
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

export default function TelegramMiniAppPage() {
  const [businesses, setBusinesses] = useState<MiniAppBusiness[]>([])
  const [selectedSlug, setSelectedSlug] = useState('')
  const [host, setHost] = useState<MiniAppHost | null>(null)
  const [branches, setBranches] = useState<MiniAppBranch[]>([])
  const [staff, setStaff] = useState<MiniAppStaff[]>([])
  const [services, setServices] = useState<MiniAppService[]>([])

  const [selectedBranchId, setSelectedBranchId] = useState('')
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [selectedStaffId, setSelectedStaffId] = useState('')
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [slots, setSlots] = useState<SlotItem[]>([])
  const [slotsError, setSlotsError] = useState<string | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null)

  const [accessCode, setAccessCode] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'ONLINE' | 'FREE'>('CASH')
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string | number | boolean>>({})
  const [attendeeName, setAttendeeName] = useState('')
  const [attendeePhone, setAttendeePhone] = useState('')

  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmedText, setConfirmedText] = useState<string | null>(null)
  const [pendingPaymentUrl, setPendingPaymentUrl] = useState<string | null>(null)

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const slugParam = (sp.get('slug') || '').trim().toLowerCase()

    fetch('/api/v1/marketplace/search?limit=12', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const list: MiniAppBusiness[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (slugParam) {
          setSelectedSlug(slugParam)
        } else if (list.length > 0) {
          setSelectedSlug(list[0].slug)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!selectedSlug) return
    let active = true
    setHost(null)
    setBranches([])
    setStaff([])
    setServices([])
    setSelectedBranchId('')
    setSelectedServiceId('')
    setSelectedStaffId('')
    setSlots([])
    setSlotsError(null)
    setSelectedSlot(null)
    setAccessCode('')
    setIntakeAnswers({})
    setError(null)

    fetch(`/api/v1/public/hosts/${encodeURIComponent(selectedSlug)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return
        if (data.error) {
          setError(data.error)
          return
        }
        const hostInfo: MiniAppHost | null = data.host ?? null
        const branchList: MiniAppBranch[] = Array.isArray(data.branches) ? data.branches : []
        const staffList: MiniAppStaff[] = Array.isArray(data.staff) ? data.staff : []
        const serviceList: MiniAppService[] = Array.isArray(data.services)
          ? data.services
          : Array.isArray(data.eventTypes)
            ? data.eventTypes
            : []

        setHost(hostInfo)
        setBranches(branchList)
        setStaff(staffList)
        setServices(serviceList)

        if (branchList.length === 1) {
          setSelectedBranchId(branchList[0].id)
        }
        if (serviceList.length > 0) {
          setSelectedServiceId(serviceList[0].id)
        }
      })
      .catch(() => {
        if (active) setError('خطا در دریافت اطلاعات کسب‌وکار.')
      })

    return () => {
      active = false
    }
  }, [selectedSlug])

  const filteredServices = useMemo(() => {
    if (!selectedBranchId) return services
    return services.filter((s) => !s.branchId || s.branchId === selectedBranchId)
  }, [services, selectedBranchId])

  useEffect(() => {
    if (
      filteredServices.length > 0 &&
      !filteredServices.some((s) => s.id === selectedServiceId)
    ) {
      setSelectedServiceId(filteredServices[0].id)
      setSelectedStaffId('')
      setSelectedSlot(null)
    }
  }, [filteredServices, selectedServiceId])

  const selectedService = useMemo(
    () => filteredServices.find((s) => s.id === selectedServiceId) ?? null,
    [filteredServices, selectedServiceId],
  )

  const eligibleStaff = useMemo(() => {
    if (!selectedService) return []
    return staff.filter((m) => {
      if (selectedBranchId && m.branchId && m.branchId !== selectedBranchId) return false
      if (selectedService.staffMemberIds && selectedService.staffMemberIds.length > 0) {
        return selectedService.staffMemberIds.includes(m.id)
      }
      return true
    })
  }, [staff, selectedService, selectedBranchId])

  useEffect(() => {
    if (selectedStaffId && !eligibleStaff.some((m) => m.id === selectedStaffId)) {
      setSelectedStaffId('')
    }
  }, [eligibleStaff, selectedStaffId])

  const isPaidService = Boolean(selectedService && selectedService.priceToman > 0)
  const canPayOnline = Boolean(
    isPaidService &&
      selectedService?.allowOnline !== false &&
      host?.allowOnlinePayment !== false,
  )
  const canPayCash = Boolean(
    !isPaidService ||
      (selectedService?.allowCash !== false && host?.allowCashPayment !== false),
  )
  const depositPercent = selectedService?.depositPercent ?? 0
  const hasPartialDeposit = Boolean(
    isPaidService && depositPercent > 0 && depositPercent < 100 && paymentMethod === 'ONLINE',
  )
  const depositAmount = hasPartialDeposit && selectedService
    ? Math.max(100, Math.round((selectedService.priceToman * depositPercent) / 100))
    : 0

  useEffect(() => {
    if (!isPaidService) {
      setPaymentMethod('FREE')
    } else if (paymentMethod === 'FREE') {
      setPaymentMethod(canPayOnline ? 'ONLINE' : 'CASH')
    } else if (paymentMethod === 'ONLINE' && !canPayOnline && canPayCash) {
      setPaymentMethod('CASH')
    } else if (paymentMethod === 'CASH' && !canPayCash && canPayOnline) {
      setPaymentMethod('ONLINE')
    }
  }, [isPaidService, canPayOnline, canPayCash, paymentMethod])

  useEffect(() => {
    if (!selectedServiceId || !selectedDate) {
      setSlots([])
      setSlotsError(null)
      return
    }
    let active = true
    const dateStr = formatIsoDateLocal(selectedDate)
    const sp = new URLSearchParams({
      eventTypeId: selectedServiceId,
      date: dateStr,
    })
    if (host?.id) sp.set('hostId', host.id)
    if (selectedBranchId) sp.set('branchId', selectedBranchId)
    if (selectedStaffId) sp.set('staffMemberId', selectedStaffId)
    if (accessCode.trim()) sp.set('code', accessCode.trim())

    fetch(`/api/v1/public/slots?${sp.toString()}`, { cache: 'no-store' })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}))
        if (!active) return
        if (!r.ok) {
          setSlots([])
          setSelectedSlot(null)
          setSlotsError(data.error || 'خطا در دریافت ساعت‌های آزاد.')
          return
        }
        setSlotsError(null)
        setSlots(Array.isArray(data.slots) ? data.slots : [])
        setSelectedSlot(null)
      })
      .catch(() => {
        if (active) {
          setSlots([])
          setSlotsError('خطا در دریافت ساعت‌های آزاد.')
        }
      })

    return () => {
      active = false
    }
  }, [selectedServiceId, selectedDate, host?.id, selectedBranchId, selectedStaffId, accessCode])

  const submitMiniAppBooking = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      if (!selectedServiceId || !selectedSlot) return
      setSubmitting(true)
      setError(null)
      setConfirmedText(null)
      setPendingPaymentUrl(null)

      if (host?.requiresPasscode && !accessCode.trim()) {
        setError('برای رزرو از این صفحهٔ خصوصی باید رمز دسترسی را وارد کنید.')
        setSubmitting(false)
        return
      }

      const intakeFields = selectedService?.intakeFields ?? []
      for (const field of intakeFields) {
        if (!field.isRequired) continue
        const val = intakeAnswers[field.key]
        if (
          val === undefined ||
          val === null ||
          val === '' ||
          (field.fieldType === 'CHECKBOX' && val !== true)
        ) {
          setError(`پاسخ به «${field.labelFa}» الزامی است.`)
          setSubmitting(false)
          return
        }
      }

      try {
        const res = await fetch('/api/bookings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventTypeId: selectedServiceId,
            startTime: selectedSlot.startTime,
            attendeeName: attendeeName.trim(),
            attendeePhone: attendeePhone.trim(),
            branchId: selectedBranchId || null,
            staffMemberId: selectedStaffId || null,
            paymentMethod: isPaidService ? paymentMethod : 'FREE',
            sourceChannel: 'TELEGRAM',
            intakeAnswers: Object.keys(intakeAnswers).length > 0 ? intakeAnswers : undefined,
            ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {}),
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          setError(data.error || 'خطا در ثبت نوبت.')
          return
        }

        const safeUrl = safePaymentHref(data.paymentUrl)
        if (safeUrl && data.booking?.status !== 'PENDING_APPROVAL') {
          window.location.assign(safeUrl)
          return
        }

        setPendingPaymentUrl(safeUrl)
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
    [
      selectedServiceId,
      selectedSlot,
      selectedService,
      selectedBranchId,
      selectedStaffId,
      host?.requiresPasscode,
      accessCode,
      intakeAnswers,
      attendeeName,
      attendeePhone,
      isPaidService,
      paymentMethod,
    ],
  )

  const selectedSlugInList = businesses.some((b) => b.slug === selectedSlug)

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
          <a
            href={selectedSlug ? `/${encodeURIComponent(selectedSlug)}` : '/'}
            className="text-xs font-medium text-primary hover:underline"
          >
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
            {pendingPaymentUrl && (
              <a
                href={pendingPaymentUrl}
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-white hover:bg-primary/90"
              >
                ادامه و پرداخت آنلاین
              </a>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setConfirmedText(null)
                setPendingPaymentUrl(null)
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
                {!selectedSlugInList && selectedSlug && (
                  <option value={selectedSlug}>{host?.name || selectedSlug}</option>
                )}
                {businesses.map((b) => (
                  <option key={b.id} value={b.slug}>
                    {b.name} {b.city ? `(${b.city})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {host?.requiresPasscode && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                  رمز دسترسی صفحهٔ خصوصی
                </label>
                <input
                  type="password"
                  dir="ltr"
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder="رمز دریافتی از کسب‌وکار"
                  className="field text-center"
                  data-testid="tg-access-code-input"
                  required
                />
              </div>
            )}

            {branches.length > 1 && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden />
                  انتخاب شعبه
                </label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => {
                    setSelectedBranchId(e.target.value)
                    setSelectedStaffId('')
                    setSelectedSlot(null)
                  }}
                  data-testid="tg-branch-select"
                  className="field"
                >
                  <option value="">همه شعبه‌ها</option>
                  {branches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name} {br.city ? `(${br.city})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {filteredServices.length > 0 && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <CalendarCheck className="h-3.5 w-3.5 text-primary" aria-hidden />
                  انتخاب خدمت
                </label>
                <select
                  value={selectedServiceId}
                  onChange={(e) => {
                    setSelectedServiceId(e.target.value)
                    setSelectedStaffId('')
                    setIntakeAnswers({})
                    setSelectedSlot(null)
                  }}
                  data-testid="tg-service-select"
                  className="field"
                >
                  {filteredServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.titleFa}
                    </option>
                  ))}
                </select>
                {selectedService && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 tabular-nums">
                    <span>
                      مدت: {toPersianDigits(String(selectedService.durationMinutes || 30))} دقیقه
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatToman(selectedService.priceToman)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {eligibleStaff.length > 0 && (
              <div>
                <label className="field-label flex items-center gap-1.5">
                  <UserRound className="h-3.5 w-3.5 text-primary" aria-hidden />
                  انتخاب متخصص
                </label>
                <select
                  value={selectedStaffId}
                  onChange={(e) => {
                    setSelectedStaffId(e.target.value)
                    setSelectedSlot(null)
                  }}
                  data-testid="tg-staff-select"
                  className="field"
                >
                  <option value="">بدون اولویت (اولین متخصص آزاد)</option>
                  {eligibleStaff.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName}
                      {m.specialtyTitle ? ` — ${m.specialtyTitle}` : ''}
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
                {slotsError ? (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs text-amber-800">
                    {slotsError}
                  </p>
                ) : slots.length === 0 ? (
                  <p className="rounded-xl border border-slate-200 p-3 text-center text-xs text-slate-500">
                    زمانی در این روز خالی نیست.
                  </p>
                ) : (
                  <div className="grid max-h-60 grid-cols-3 gap-2 overflow-y-auto pl-0.5">
                    {slots.map((slot) => (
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

                {(selectedService?.intakeFields?.length ?? 0) > 0 && (
                  <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <p className="text-xs font-semibold text-slate-700">اطلاعات تکمیلی پذیرش</p>
                    {selectedService!.intakeFields!.map((field) => {
                      const val = intakeAnswers[field.key]
                      return (
                        <div key={field.key}>
                          {field.fieldType === 'CHECKBOX' ? (
                            <label className="flex items-center gap-2 text-xs text-slate-700">
                              <input
                                type="checkbox"
                                checked={val === true}
                                required={field.isRequired}
                                onChange={(e) =>
                                  setIntakeAnswers((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.checked,
                                  }))
                                }
                              />
                              <span>
                                {field.labelFa}
                                {field.isRequired ? ' *' : ''}
                              </span>
                            </label>
                          ) : (
                            <>
                              <label className="field-label">
                                {field.labelFa}
                                {field.isRequired ? ' *' : ''}
                              </label>
                              {field.fieldType === 'TEXTAREA' ? (
                                <textarea
                                  rows={2}
                                  required={field.isRequired}
                                  value={typeof val === 'string' ? val : ''}
                                  onChange={(e) =>
                                    setIntakeAnswers((prev) => ({
                                      ...prev,
                                      [field.key]: e.target.value,
                                    }))
                                  }
                                  className="field h-auto py-2 text-xs"
                                />
                              ) : field.fieldType === 'SELECT' ? (
                                <select
                                  required={field.isRequired}
                                  value={typeof val === 'string' ? val : ''}
                                  onChange={(e) =>
                                    setIntakeAnswers((prev) => ({
                                      ...prev,
                                      [field.key]: e.target.value,
                                    }))
                                  }
                                  className="field text-xs"
                                >
                                  <option value="">انتخاب کنید</option>
                                  {(field.options ?? []).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type={field.fieldType === 'NUMBER' ? 'number' : 'text'}
                                  required={field.isRequired}
                                  value={
                                    typeof val === 'string' || typeof val === 'number'
                                      ? String(val)
                                      : ''
                                  }
                                  onChange={(e) =>
                                    setIntakeAnswers((prev) => ({
                                      ...prev,
                                      [field.key]:
                                        field.fieldType === 'NUMBER'
                                          ? Number(e.target.value)
                                          : e.target.value,
                                    }))
                                  }
                                  className="field text-xs"
                                />
                              )}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {isPaidService && (canPayOnline || canPayCash) && (
                  <div className="space-y-2">
                    <label className="field-label flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-primary" aria-hidden />
                      روش پرداخت
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {canPayOnline && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('ONLINE')}
                          data-testid="tg-pay-online"
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                            paymentMethod === 'ONLINE'
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          پرداخت آنلاین
                        </button>
                      )}
                      {canPayCash && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('CASH')}
                          data-testid="tg-pay-cash"
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                            paymentMethod === 'CASH'
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          پرداخت در محل
                        </button>
                      )}
                    </div>
                    {hasPartialDeposit && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900 tabular-nums">
                        مبلغ قابل پرداخت در این مرحله ({toPersianDigits(String(depositPercent))}٪
                        بیعانه): {formatToman(depositAmount)}
                      </p>
                    )}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitting}
                  data-testid="tg-submit-btn"
                >
                  {submitting
                    ? 'در حال ثبت...'
                    : paymentMethod === 'ONLINE' && isPaidService
                      ? 'ثبت نوبت و انتقال به درگاه'
                      : 'تأیید رزرو در تلگرام'}
                </Button>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  )
}
