// src/app/[username]/page.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import {
  Calendar,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  MapPin,
  MessageSquareText,
  Phone,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import {
  formatIsoDateLocal,
  formatJalali,
  jalaliMonthName,
  toJalaliDisplay,
  toPersianDigits,
} from '@/lib/jalali/adapter'
import type { IntakeFieldRecord } from '@/lib/tenants/types'

interface PublicService {
  id: string
  title: string
  titleFa: string
  description?: string
  durationMinutes: number
  capacity?: number
  priceToman?: number
  priceLabel?: string
  requiresApproval?: boolean
  allowCash?: boolean
  allowOnline?: boolean
  depositPercent?: number
  branchId?: string | null
  staffMemberIds?: string[]
  intakeFields?: IntakeFieldRecord[]
}

interface PublicMembershipPlan {
  id: string
  businessId: string
  nameFa: string
  billingCycle: 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK'
  durationDays: number
  sessionCredits: number | null
  priceToman: number
}

interface ActiveCustomerPass {
  id: string
  planNameFa: string
  remainingCredits: number | null
}

interface PublicBranch {
  id: string
  name: string
  city: string
  neighborhood: string
  address: string
  phone: string
}

interface PublicStaff {
  id: string
  displayName: string
  specialtyTitle: string
  bio: string
  branchId: string | null
}

interface ComputedSlot {
  startTime: string
  endTime: string
  label: string
  availableStaffIds?: string[]
  remainingCapacity?: number
}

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

export default function PublicBookingPage({
  params,
}: Readonly<{ params: { username: string } }>) {
  const username = params?.username || 'demo'
  const [host, setHost] = useState({
    id: 'demo-host',
    businessId: null as string | null,
    name: 'در حال بارگذاری...',
    title: 'صفحهٔ رزرو اختصاصی',
    bio: '',
    headerImageUrl: null as string | null,
    gradientClass: 'from-slate-900 via-blue-950 to-indigo-950',
    requiresPasscode: false,
  })
  const [accessCode, setAccessCode] = useState('')
  const [passcodeError, setPasscodeError] = useState<string | null>(null)
  const [branches, setBranches] = useState<PublicBranch[]>([])
  const [staffList, setStaffList] = useState<PublicStaff[]>([])
  const [eventTypes, setEventTypes] = useState<PublicService[]>([])
  const [membershipPlans, setMembershipPlans] = useState<PublicMembershipPlan[]>([])
  const [activePasses, setActivePasses] = useState<ActiveCustomerPass[]>([])
  const [buyingPlan, setBuyingPlan] = useState<PublicMembershipPlan | null>(null)
  const [planBuyerPhone, setPlanBuyerPhone] = useState('')
  const [planPaymentMethod, setPlanPaymentMethod] = useState<'ONLINE' | 'CASH'>('ONLINE')
  const [planNotice, setPlanNotice] = useState<string | null>(null)

  const [pageError, setPageError] = useState<string | null>(null)

  const [step, setStep] = useState<'event' | 'date' | 'attendee' | 'confirm'>('event')
  const [selectedBranchId, setSelectedBranchId] = useState<string>('')
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null)
  const [selectedStaffId, setSelectedStaffId] = useState<string>('any')
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [slots, setSlots] = useState<ComputedSlot[]>([])
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState<ComputedSlot | null>(null)

  const [attendeeName, setAttendeeName] = useState('')
  const [attendeePhone, setAttendeePhone] = useState('')
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string | boolean>>({})

  const [paymentMethod, setPaymentMethod] = useState<'ONLINE' | 'CASH' | 'MEMBERSHIP'>('ONLINE')
  const [selectedMembershipId, setSelectedMembershipId] = useState('')
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string
    discountAmountToman: number
    netAmountToman: number
  } | null>(null)
  const [couponMessage, setCouponMessage] = useState<string | null>(null)

  const [booking, setBooking] = useState<{
    id: string
    eventTypeId: string
    staffName?: string | null
    attendeeName: string
    attendeePhone: string
    startTime: string
    endTime: string
    status: string
    paymentMethod?: string
    paymentStatus?: string
    netAmountToman?: number
    timeLabel?: string
  } | null>(null)
  const [pendingPaymentUrl, setPendingPaymentUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Customer reschedule request state on confirm view
  const [showRescheduleBox, setShowRescheduleBox] = useState(false)
  const [rescheduleDate, setRescheduleDate] = useState<Date | null>(null)
  const [rescheduleTime, setRescheduleTime] = useState('11:00')
  const [rescheduleReason, setRescheduleReason] = useState('')
  const [rescheduleNotice, setRescheduleNotice] = useState<string | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2200)
    } catch {
      setCopiedLink(false)
    }
  }

  useEffect(() => {
    let active = true
    fetch(`/api/v1/public/hosts/${encodeURIComponent(username)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!active) return
        if (!res.ok) {
          setPageError(data.error || 'صفحهٔ کسب‌وکار یافت نشد.')
          return
        }
        if (data.host) {
          setHost({
            id: data.host.id,
            businessId: data.host.businessId ?? null,
            name: data.host.name,
            title: data.host.title,
            bio: data.host.bio,
            headerImageUrl: data.host.headerImageUrl ?? null,
            gradientClass:
              data.host.gradientClass || 'from-slate-900 via-blue-950 to-indigo-950',
            requiresPasscode: Boolean(data.host.requiresPasscode),
          })
        }
        const loadedBranches: PublicBranch[] = Array.isArray(data.branches)
          ? data.branches
          : []
        setBranches(loadedBranches)
        if (loadedBranches.length > 0) {
          setSelectedBranchId(loadedBranches[0].id)
        }
        setStaffList(Array.isArray(data.staff) ? data.staff : [])
        if (Array.isArray(data.services)) {
          setEventTypes(data.services)
        }
        setMembershipPlans(Array.isArray(data.membershipPlans) ? data.membershipPlans : [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [username])

  useEffect(() => {
    if (!host.businessId) return
    const cleanPhone = attendeePhone.trim()
    const sp = new URLSearchParams({ businessId: host.businessId })
    if (cleanPhone.length >= 10) sp.set('phone', cleanPhone)
    fetch(`/api/v1/memberships/my?${sp.toString()}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        const list: ActiveCustomerPass[] = Array.isArray(data.memberships)
          ? data.memberships
          : []
        setActivePasses(list)
        if (list.length > 0 && !selectedMembershipId) {
          setSelectedMembershipId(list[0].id)
        }
      })
      .catch(() => {})
  }, [host.businessId, attendeePhone, selectedMembershipId])

  const event = useMemo(
    () => eventTypes.find((e) => e.id === selectedEvent),
    [eventTypes, selectedEvent],
  )

  const eligibleStaff = useMemo(() => {
    if (!event) return staffList
    let list = staffList
    if (selectedBranchId) {
      list = list.filter((s) => !s.branchId || s.branchId === selectedBranchId)
    }
    if (event.staffMemberIds && event.staffMemberIds.length > 0) {
      list = list.filter((s) => event.staffMemberIds!.includes(s.id))
    }
    return list
  }, [event, staffList, selectedBranchId])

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
    const sp = new URLSearchParams({
      eventTypeId: selectedEvent,
      date: dateIso,
      hostId: host.id,
    })
    if (selectedBranchId) sp.set('branchId', selectedBranchId)
    if (selectedStaffId) sp.set('staffMemberId', selectedStaffId)
    if (accessCode.trim()) sp.set('code', accessCode.trim())

    fetch(`/api/v1/public/slots?${sp.toString()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}))
        if (!active) return
        if (res.status === 403 && data.requiresPasscode) {
          setPasscodeError(data.error || 'برای مشاهدهٔ زمان‌ها، رمز دسترسی را وارد کنید.')
          setSlots([])
          return
        }
        setPasscodeError(null)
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
  }, [selectedEvent, selectedDate, host.id, selectedBranchId, selectedStaffId, accessCode])

  const handleSelectEvent = (id: string) => {
    const picked = eventTypes.find((e) => e.id === id)
    setSelectedEvent(id)
    setSelectedStaffId('any')
    setSelectedDate(null)
    setSelectedSlot(null)
    setSlots([])
    setIntakeAnswers({})
    setCouponCode('')
    setAppliedCoupon(null)
    setCouponMessage(null)
    setPendingPaymentUrl(null)
    setPaymentMethod(picked?.allowCash === false ? 'ONLINE' : 'CASH')
    setError(null)
    setStep('date')
  }

  const handleApplyCoupon = async () => {
    if (!host.businessId || !event || !couponCode.trim()) return
    setCouponMessage(null)
    const res = await fetch('/api/v1/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessId: host.businessId,
        code: couponCode.trim(),
        grossAmountToman: event.priceToman ?? 0,
        customerPhone: attendeePhone || undefined,
      }),
    })
    const data = await res.json()
    if (!res.ok || !data.valid) {
      setAppliedCoupon(null)
      setCouponMessage(data.error || 'کد تخفیف معتبر نیست.')
      return
    }
    setAppliedCoupon({
      code: data.coupon.code,
      discountAmountToman: data.breakdown.discountAmountToman,
      netAmountToman: data.breakdown.netAmountToman,
    })
    setCouponMessage('کد تخفیف با موفقیت اعمال شد.')
  }

  const handlePurchaseMembership = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!buyingPlan || !host.businessId) return
    setPlanNotice(null)
    setError(null)
    const res = await fetch('/api/v1/memberships/my', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        businessId: host.businessId,
        planId: buyingPlan.id,
        paymentMethod: planPaymentMethod,
        customerPhone: planBuyerPhone || attendeePhone || undefined,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error || 'خطا در خرید اشتراک.')
      return
    }
    if (data.paymentUrl) {
      window.location.assign(data.paymentUrl)
      return
    }
    setBuyingPlan(null)
    setPlanNotice('اشتراک باشگاه با موفقیت فعال شد و اکنون می‌توانید با اعتبار آن نوبت بگیرید.')
    if (planBuyerPhone && !attendeePhone) {
      setAttendeePhone(planBuyerPhone)
    }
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

    const isPaidService = (event?.priceToman ?? 0) > 0
    const finalMethod =
      paymentMethod === 'MEMBERSHIP'
        ? 'MEMBERSHIP'
        : isPaidService
          ? paymentMethod
          : 'FREE'

    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          eventTypeId: selectedEvent,
          branchId: selectedBranchId || null,
          staffMemberId: selectedStaffId || 'any',
          attendeeName,
          attendeePhone,
          startTime: selectedSlot.startTime,
          endTime: selectedSlot.endTime,
          intakeAnswers,
          paymentMethod: finalMethod,
          ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {}),
          ...(appliedCoupon?.code ? { couponCode: appliedCoupon.code } : {}),
          ...(finalMethod === 'MEMBERSHIP' && selectedMembershipId
            ? { customerMembershipId: selectedMembershipId }
            : {}),
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'خطا در ایجاد رزرو.')
        setLoading(false)
        return
      }

      if (data.paymentUrl && data.booking?.status !== 'PENDING_APPROVAL') {
        window.location.assign(data.paymentUrl)
        return
      }

      setPendingPaymentUrl(data.paymentUrl ?? null)
      setBooking(data.booking)
      setStep('confirm')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmitRescheduleRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!booking || !rescheduleDate) return
    setRescheduleNotice(null)

    const [h, m] = rescheduleTime.split(':').map((n) => parseInt(n, 10))
    const utcMs =
      Date.UTC(
        rescheduleDate.getFullYear(),
        rescheduleDate.getMonth(),
        rescheduleDate.getDate(),
        h || 0,
        m || 0,
        0,
        0,
      ) -
      (3 * 60 + 30) * 60 * 1000

    const res = await fetch('/api/v1/reschedule-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: booking.id,
        attendeePhone: booking.attendeePhone,
        proposedStartTime: new Date(utcMs).toISOString(),
        reason: rescheduleReason,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setRescheduleNotice(data.error || 'خطا در ثبت درخواست.')
      return
    }
    setRescheduleNotice('درخواست تغییر زمان شما به مدیر کسب‌وکار ارسال شد.')
    setShowRescheduleBox(false)
  }

  const handleNewBooking = () => {
    setStep('event')
    setSelectedEvent(null)
    setSelectedDate(null)
    setSelectedSlot(null)
    setSlots([])
    setAttendeeName('')
    setAttendeePhone('')
    setIntakeAnswers({})
    setBooking(null)
    setError(null)
    setShowRescheduleBox(false)
    setRescheduleNotice(null)
  }

  const jalali = selectedDate ? toJalaliDisplay(selectedDate) : null
  const jalaliDisplay = jalali
    ? `${jalaliMonthName(jalali.jm)} ${formatJalali(jalali)}`
    : null
  const activeStep = step === 'event' ? 0 : step === 'date' ? 1 : 2
  const activeBranch = branches.find((b) => b.id === selectedBranchId)
  const visibleBranchStaff = useMemo(() => {
    if (!selectedBranchId) return staffList
    return staffList.filter((s) => !s.branchId || s.branchId === selectedBranchId)
  }, [staffList, selectedBranchId])
  const selectedStaffRecord = useMemo(
    () => staffList.find((s) => s.id === selectedStaffId) ?? null,
    [staffList, selectedStaffId],
  )

  if (pageError) {
    return (
      <div className="min-h-screen bg-[#FAFAF8] p-8 text-center text-slate-900">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-600" aria-hidden />
          <h1 className="mt-4 text-lg font-bold">{pageError}</h1>
          <a
            href="/"
            className="mt-5 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
          >
            بازگشت به صفحهٔ اصلی
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-testid="public-booking-page">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold text-slate-900">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 sm:flex">
            <a href="/" className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0">
              کسب‌وکارها
            </a>
            <a href="/account/inbox" className="transition-colors hover:text-slate-900 hover:underline whitespace-nowrap shrink-0">
              پیام‌های من
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden font-mono text-xs font-medium text-slate-500 sm:inline" dir="ltr">
              @{username}
            </span>
            <a
              href="/account"
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              نوبت‌های من
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Custom or Preset Hero Header Banner — measured dark scrim keeps all text readable inside banner bounds */}
        <section
          data-testid="business-header-banner"
          className={`relative mb-6 flex min-h-[240px] flex-col justify-end overflow-hidden rounded-3xl bg-slate-900 bg-gradient-to-br ${host.gradientClass} text-white sm:min-h-[270px]`}
        >
          {host.headerImageUrl && (
            <>
              <Image
                src={host.headerImageUrl}
                alt={host.name}
                fill
                priority
                sizes="(max-width: 1200px) 100vw, 1152px"
                referrerPolicy="no-referrer"
                className="object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/20"
              />
            </>
          )}

          <div className="relative z-10 flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-end sm:p-8">
            <div className="flex items-start gap-4 min-w-0">
              <div className="hidden h-14 w-14 shrink-0 place-items-center rounded-2xl border border-white/25 bg-white/15 text-xl font-bold text-white backdrop-blur-md sm:grid">
                {host.name.trim().charAt(0) || 'ت'}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-200">
                  <span>{host.title}</span>
                  {activeBranch && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeBranch.city}
                        {activeBranch.neighborhood ? `، ${activeBranch.neighborhood}` : ''}
                      </span>
                    </>
                  )}
                  {visibleBranchStaff.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {toPersianDigits(String(visibleBranchStaff.length))} متخصص فعال
                      </span>
                    </>
                  )}
                </div>

                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white text-balance sm:text-3xl">
                  {host.name}
                </h1>

                {host.bio && (
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-100">
                    {host.bio}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCopyShareLink}
                data-testid="copy-business-link-btn"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/25 bg-white/15 px-3.5 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-white/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                    لینک کپی شد
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden />
                    اشتراک‌گذاری صفحه
                  </>
                )}
              </button>
              <a
                href="/account/inbox"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-3.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="h-3.5 w-3.5 text-primary" aria-hidden />
                گفتگو با کسب‌وکار
              </a>
            </div>
          </div>
        </section>

        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_28px_56px_-36px_rgba(15,23,42,0.28)] lg:grid lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          <aside className="flex flex-col justify-between gap-6 border-b border-slate-100 bg-slate-50/70 p-6 sm:p-7 lg:border-b-0 lg:border-l">
            <div className="space-y-5">
              {/* Stepper at top of sidebar for instant orientation */}
              <ol className="space-y-3 text-xs">
                {STEP_LABELS.map((label, index) => (
                  <li key={label} className="flex items-center gap-2.5">
                    <span
                      className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                        index < activeStep
                          ? 'bg-primary text-white'
                          : index === activeStep
                            ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                            : 'bg-white text-slate-400 ring-1 ring-slate-200'
                      }`}
                    >
                      {index < activeStep ? '✓' : toPersianDigits(String(index + 1))}
                    </span>
                    <span
                      className={
                        index === activeStep
                          ? 'font-bold text-slate-900'
                          : index < activeStep
                            ? 'font-medium text-slate-700'
                            : 'text-slate-500'
                      }
                    >
                      {label}
                    </span>
                  </li>
                ))}
              </ol>

              {/* Live selection summary — only shows real chosen details */}
              {(event || jalaliDisplay) && (
                <div className="space-y-2 border-t border-slate-200/70 pt-4 text-xs">
                  <p className="font-semibold text-slate-500">خلاصهٔ انتخاب شما</p>
                  {event && (
                    <div className="flex items-start gap-2 font-semibold text-slate-900">
                      <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                      <div>
                        <p>{event.titleFa}</p>
                        <p className="mt-0.5 font-normal text-slate-500 tabular-nums">
                          {toPersianDigits(String(event.durationMinutes))} دقیقه ·{' '}
                          {event.priceLabel ?? 'رایگان'}
                        </p>
                      </div>
                    </div>
                  )}
                  {selectedStaffRecord && (
                    <p className="flex items-center gap-2 text-slate-700">
                      <User className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                      {selectedStaffRecord.displayName}
                    </p>
                  )}
                  {jalaliDisplay && (
                    <p className="flex items-center gap-2 text-slate-700 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                      {selectedSlot
                        ? `${jalaliDisplay} · ساعت ${toPersianDigits(selectedSlot.label)}`
                        : jalaliDisplay}
                    </p>
                  )}
                </div>
              )}

              {/* Active branch card with clickable phone */}
              {activeBranch && (
                <div className="border-t border-slate-200/70 pt-4 text-xs">
                  <p className="flex items-center gap-1.5 font-bold text-slate-900">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    {activeBranch.name} ({activeBranch.city})
                  </p>
                  {activeBranch.address && (
                    <p className="mt-1.5 leading-5 text-slate-600">{activeBranch.address}</p>
                  )}
                  {activeBranch.phone && (
                    <a
                      href={`tel:${activeBranch.phone}`}
                      dir="ltr"
                      className="mt-2 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-primary hover:underline"
                    >
                      <Phone className="h-3 w-3" aria-hidden />
                      {activeBranch.phone}
                    </a>
                  )}
                </div>
              )}

              {/* Specialists preview so visitors immediately see real staff */}
              {visibleBranchStaff.length > 0 && (
                <div className="border-t border-slate-200/70 pt-4 text-xs">
                  <p className="mb-2.5 flex items-center gap-1.5 font-bold text-slate-800">
                    <Users className="h-3.5 w-3.5 text-primary" aria-hidden />
                    تیم متخصصان ({toPersianDigits(String(visibleBranchStaff.length))})
                  </p>
                  <div className="space-y-2">
                    {visibleBranchStaff.slice(0, 4).map((st) => (
                      <div key={st.id} className="flex items-center gap-2.5">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-200/80 text-[11px] font-bold text-slate-700">
                          {st.displayName.trim().charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-800">{st.displayName}</p>
                          {st.specialtyTitle && (
                            <p className="truncate text-[11px] text-slate-500">
                              {st.specialtyTitle}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <p className="border-t border-slate-200/70 pt-4 text-[11px] leading-5 text-slate-500">
              تمامی ساعت‌ها بر اساس وقت رسمی تهران محاسبه و بلافاصله پس از ثبت تایید می‌شوند.
            </p>
          </aside>

          <section className="p-6 sm:p-8">
            {step === 'confirm' && booking ? (
              <div className="text-center" data-testid="confirmation">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                  <Check className="h-6 w-6" aria-hidden />
                </span>
                <h2 className="mt-4 text-2xl font-bold text-slate-900" data-testid="confirm-title">
                  {booking.status === 'PENDING_APPROVAL'
                    ? 'درخواست رزرو ثبت شد (در انتظار تایید)'
                    : 'رزرو با موفقیت انجام شد'}
                </h2>

                <div
                  className="mt-5 space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-5 text-right text-sm"
                  data-testid="booking-summary"
                >
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">رویداد</span>
                    <span className="font-medium text-slate-900">{event?.titleFa}</span>
                  </p>
                  {booking.staffName && (
                    <p className="flex justify-between gap-4">
                      <span className="text-slate-500">متخصص</span>
                      <span className="font-medium text-slate-900">{booking.staffName}</span>
                    </p>
                  )}
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">تاریخ</span>
                    <span className="font-medium text-slate-900">{jalaliDisplay}</span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">زمان</span>
                    <span className="font-medium text-slate-900 tabular-nums">
                      {toPersianDigits(
                        booking.timeLabel ||
                          selectedSlot?.label ||
                          formatTehranTime(booking.startTime),
                      )}
                    </span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">متقاضی</span>
                    <span className="font-medium text-slate-900">{booking.attendeeName}</span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">تلفن</span>
                    <span className="font-medium text-slate-900">{booking.attendeePhone}</span>
                  </p>
                  <p className="flex justify-between gap-4">
                    <span className="text-slate-500">وضعیت</span>
                    <span
                      className={`font-semibold ${
                        booking.status === 'PENDING_APPROVAL'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {booking.status === 'PENDING_APPROVAL'
                        ? 'در انتظار تایید کسب‌وکار'
                        : 'تایید شده'}
                    </span>
                  </p>
                </div>

                {rescheduleNotice && (
                  <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    {rescheduleNotice}
                  </p>
                )}

                {showRescheduleBox && (
                  <form
                    onSubmit={handleSubmitRescheduleRequest}
                    className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-right"
                  >
                    <p className="text-xs font-bold text-slate-800">
                      درخواست تغییر زمان نوبت
                    </p>
                    <JalaliDatePicker value={rescheduleDate} onChange={setRescheduleDate} />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="time"
                        value={rescheduleTime}
                        onChange={(e) => setRescheduleTime(e.target.value)}
                        className="field text-xs"
                        required
                      />
                      <input
                        type="text"
                        value={rescheduleReason}
                        onChange={(e) => setRescheduleReason(e.target.value)}
                        placeholder="توضیح یا علت جابه‌جایی"
                        className="field text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowRescheduleBox(false)}
                      >
                        بستن
                      </Button>
                      <Button type="submit" size="sm" disabled={!rescheduleDate}>
                        ارسال درخواست تغییر زمان
                      </Button>
                    </div>
                  </form>
                )}

                <div className="mt-5 flex flex-wrap gap-3">
                  {pendingPaymentUrl && (
                    <a
                      href={pendingPaymentUrl}
                      data-testid="proceed-online-payment-btn"
                      className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:bg-primary/90"
                    >
                      پرداخت آنلاین رزرو
                    </a>
                  )}
                  <Button onClick={handleNewBooking} className="flex-1" variant="outline">
                    رزرو جدید
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowRescheduleBox((v) => !v)}
                  >
                    درخواست تغییر زمان
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-slate-900">رزرو نوبت</h2>

                {error && (
                  <div
                    data-testid="booking-error"
                    className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                  >
                    {error}
                  </div>
                )}

                {step === 'event' && (
                  <div className="mt-6 space-y-5" data-testid="event-selection">
                    {branches.length > 1 && (
                      <div>
                        <label className="field-label">انتخاب شعبه</label>
                        <select
                          value={selectedBranchId}
                          onChange={(e) => setSelectedBranchId(e.target.value)}
                          className="field"
                          data-testid="branch-selector"
                        >
                          {branches.map((br) => (
                            <option key={br.id} value={br.id}>
                              {br.name} — {br.city}
                              {br.neighborhood ? ` (${br.neighborhood})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <h3
                        className="text-lg font-semibold text-slate-900"
                        data-testid="event-section-title"
                      >
                        انتخاب خدمت
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        یکی از خدمت‌های زیر را برای رزرو انتخاب کنید.
                      </p>

                      <div className="mt-4 space-y-3" data-testid="event-list">
                        {eventTypes.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => handleSelectEvent(ev.id)}
                            className="group flex w-full items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-right transition duration-150 hover:border-primary/50 hover:bg-slate-50/70 hover:shadow-sm focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                            data-testid={`event-${ev.id}`}
                          >
                            <span className="block min-w-0 flex-1">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span
                                  className="text-sm font-bold text-slate-900 sm:text-base"
                                  data-testid="event-item-title"
                                >
                                  {ev.titleFa}
                                </span>
                                {ev.requiresApproval && (
                                  <span className="text-[11px] font-medium text-amber-700">
                                    · نیازمند تایید مدیر
                                  </span>
                                )}
                              </span>

                              {ev.description && (
                                <span className="mt-1 line-clamp-2 block text-xs leading-5 text-slate-600">
                                  {ev.description}
                                </span>
                              )}

                              <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                                  {toPersianDigits(String(ev.durationMinutes))} دقیقه
                                </span>
                                {(ev.capacity ?? 1) > 1 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>ظرفیت {toPersianDigits(String(ev.capacity))} نفر</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span>
                                  {ev.allowOnline !== false && ev.allowCash !== false
                                    ? 'پرداخت آنلاین یا نقدی'
                                    : ev.allowOnline !== false
                                      ? 'پرداخت آنلاین'
                                      : 'پرداخت نقدی در محل'}
                                </span>
                              </span>
                            </span>

                            <span className="flex items-center gap-3 shrink-0">
                              <span className="block text-left">
                                <span className="block text-sm font-bold text-slate-900 tabular-nums">
                                  {ev.priceLabel ?? 'رایگان'}
                                </span>
                                <span className="mt-0.5 block text-[11px] font-medium text-primary">
                                  انتخاب زمان
                                </span>
                              </span>
                              <ChevronLeft
                                className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                                aria-hidden
                              />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {membershipPlans.length > 0 && (
                      <div
                        className="border-t border-slate-100 pt-5"
                        data-testid="membership-plans-section"
                      >
                        <h3 className="text-base font-bold text-slate-900">
                          اشتراک‌های ماهانه و بسته‌های جلسه‌ای
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          با خرید اشتراک باشگاه، در مراحل بعدی بدون پرداخت مجدد نوبت ثبت کنید.
                        </p>
                        {planNotice && (
                          <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                            {planNotice}
                          </p>
                        )}
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {membershipPlans.map((plan) => (
                            <div
                              key={plan.id}
                              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                            >
                              <p className="text-sm font-bold text-slate-900">{plan.nameFa}</p>
                              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                                {toPersianDigits(String(plan.durationDays))} روز اعتبار
                                {plan.sessionCredits
                                  ? ` · ${toPersianDigits(String(plan.sessionCredits))} جلسه`
                                  : ' · نامحدود'}
                              </p>
                              <div className="mt-3 flex items-center justify-between gap-2">
                                <span className="text-sm font-bold text-primary tabular-nums">
                                  {toPersianDigits(
                                    new Intl.NumberFormat('en-US').format(plan.priceToman),
                                  )}{' '}
                                  تومان
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setBuyingPlan(plan)}
                                  data-testid={`buy-membership-${plan.id}`}
                                >
                                  خرید اشتراک
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>

                        {buyingPlan && (
                          <form
                            onSubmit={handlePurchaseMembership}
                            className="mt-4 space-y-3 rounded-2xl border border-primary/30 bg-white p-4"
                            data-testid="purchase-membership-form"
                          >
                            <p className="text-xs font-bold text-slate-900">
                              تکمیل خرید: {buyingPlan.nameFa}
                            </p>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <input
                                type="tel"
                                required
                                value={planBuyerPhone}
                                onChange={(e) => setPlanBuyerPhone(e.target.value)}
                                placeholder="شماره همراه (۰۹۱۲...)"
                                className="field text-xs"
                                data-testid="membership-buyer-phone"
                              />
                              <select
                                value={planPaymentMethod}
                                onChange={(e) =>
                                  setPlanPaymentMethod(e.target.value as 'ONLINE' | 'CASH')
                                }
                                className="field text-xs"
                              >
                                <option value="ONLINE">پرداخت آنلاین (درگاه بانکی)</option>
                                <option value="CASH">پرداخت نقدی در محل</option>
                              </select>
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setBuyingPlan(null)}
                              >
                                بستن
                              </Button>
                              <Button type="submit" size="sm" data-testid="confirm-buy-membership-btn">
                                ثبت و ادامه پرداخت
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {step === 'date' && (
                  <div className="mt-6" data-testid="date-selection">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900" data-testid="date-title">
                          انتخاب تاریخ و زمان
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          متخصص و روز مورد نظر را از تقویم شمسی انتخاب کنید.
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

                    {eligibleStaff.length > 0 && (
                      <div className="mt-4">
                        <label className="field-label flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-primary" aria-hidden />
                          انتخاب متخصص
                        </label>
                        <select
                          value={selectedStaffId}
                          onChange={(e) => setSelectedStaffId(e.target.value)}
                          className="field"
                          data-testid="staff-selector"
                        >
                          <option value="any">اولین متخصص آزاد (سریع‌ترین نوبت)</option>
                          {eligibleStaff.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.displayName}
                              {st.specialtyTitle ? ` — ${st.specialtyTitle}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="mt-5">
                      <JalaliDatePicker
                        data-testid="booking-jalali-picker"
                        value={selectedDate}
                        onChange={setSelectedDate}
                      />
                    </div>

                    {selectedDate && (
                      <div className="mt-5" data-testid="time-slots-section">
                        {host.requiresPasscode && (
                          <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                            <label className="block text-xs font-semibold text-amber-900">
                              این صفحهٔ رزرو خصوصی است — رمز دسترسی را وارد کنید:
                            </label>
                            <input
                              type="password"
                              dir="ltr"
                              value={accessCode}
                              onChange={(e) => setAccessCode(e.target.value)}
                              placeholder="رمز دسترسی"
                              className="field bg-white text-xs max-w-xs"
                              data-testid="public-passcode-input"
                            />
                            {passcodeError && (
                              <p className="text-xs text-red-700" data-testid="passcode-error">
                                {passcodeError}
                              </p>
                            )}
                          </div>
                        )}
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
                                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition tabular-nums ${
                                    active
                                      ? 'border-primary bg-primary text-white shadow-sm'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-primary/40 hover:bg-slate-50'
                                  }`}
                                >
                                  <span>{toPersianDigits(slot.label)}</span>
                                  {(event?.capacity ?? 1) > 1 &&
                                    slot.remainingCapacity !== undefined && (
                                      <span className="mt-0.5 block text-[10px] opacity-80">
                                        {toPersianDigits(String(slot.remainingCapacity))} جای خالی
                                      </span>
                                    )}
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
                        <h3
                          className="text-lg font-semibold text-slate-900"
                          data-testid="attendee-title"
                        >
                          اطلاعات مشترک
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          اطلاعات خود و پرسش‌های تخصصی خدمت را تکمیل کنید.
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

                    {event?.requiresApproval && (
                      <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                        این خدمت نیاز به تایید مدیر کسب‌وکار دارد و پس از ثبت در صف تایید قرار
                        می‌گیرد.
                      </p>
                    )}
                    {(event?.priceToman ?? 0) > 0 &&
                      (event?.depositPercent ?? 0) > 0 &&
                      (event?.depositPercent ?? 0) < 100 &&
                      paymentMethod === 'ONLINE' && (
                        <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                          برای پرداخت آنلاین، بیعانه{' '}
                          <span className="font-bold tabular-nums">
                            {toPersianDigits(String(event!.depositPercent))}٪
                          </span>{' '}
                          دریافت می‌شود و مابقی در محل تسویه خواهد شد.
                        </p>
                      )}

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

                      {/* Dynamic Custom Intake Form Fields */}
                      {(event?.intakeFields ?? []).length > 0 && (
                        <div className="space-y-4 border-t border-slate-100 pt-4">
                          <p className="text-xs font-bold text-slate-700">
                            اطلاعات تکمیلی پیش از جلسه
                          </p>
                          {event!.intakeFields!.map((field) => (
                            <div key={field.id} data-testid={`intake-field-${field.key}`}>
                              <label className="field-label">
                                {field.labelFa}
                                {field.isRequired && (
                                  <span className="mr-1 text-red-600">*</span>
                                )}
                              </label>

                              {field.fieldType === 'TEXTAREA' ? (
                                <textarea
                                  rows={3}
                                  required={field.isRequired}
                                  value={String(intakeAnswers[field.key] ?? '')}
                                  onChange={(e) =>
                                    setIntakeAnswers({
                                      ...intakeAnswers,
                                      [field.key]: e.target.value,
                                    })
                                  }
                                  className="field h-auto py-2.5"
                                />
                              ) : field.fieldType === 'SELECT' ? (
                                <select
                                  required={field.isRequired}
                                  value={String(intakeAnswers[field.key] ?? '')}
                                  onChange={(e) =>
                                    setIntakeAnswers({
                                      ...intakeAnswers,
                                      [field.key]: e.target.value,
                                    })
                                  }
                                  className="field"
                                >
                                  <option value="">انتخاب کنید...</option>
                                  {field.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : field.fieldType === 'CHECKBOX' ? (
                                <label className="flex items-center gap-2 text-xs text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(intakeAnswers[field.key])}
                                    onChange={(e) =>
                                      setIntakeAnswers({
                                        ...intakeAnswers,
                                        [field.key]: e.target.checked,
                                      })
                                    }
                                  />
                                  تایید می‌کنم
                                </label>
                              ) : (
                                <input
                                  type={field.fieldType === 'NUMBER' ? 'number' : 'text'}
                                  required={field.isRequired}
                                  value={String(intakeAnswers[field.key] ?? '')}
                                  onChange={(e) =>
                                    setIntakeAnswers({
                                      ...intakeAnswers,
                                      [field.key]: e.target.value,
                                    })
                                  }
                                  className="field"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Pricing, Coupon & Payment Method Checkout */}
                      {(event?.priceToman ?? 0) > 0 && (
                        <div className="space-y-4 border-t border-slate-100 pt-4">
                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2">
                            <p className="flex justify-between">
                              <span className="text-slate-600">مبلغ پایه خدمت</span>
                              <span className="font-semibold text-slate-900 tabular-nums">
                                {toPersianDigits(
                                  new Intl.NumberFormat('en-US').format(event?.priceToman ?? 0),
                                )}{' '}
                                تومان
                              </span>
                            </p>
                            {appliedCoupon && (
                              <p className="flex justify-between text-emerald-700">
                                <span>تخفیف ({appliedCoupon.code})</span>
                                <span className="font-semibold tabular-nums">
                                  -
                                  {toPersianDigits(
                                    new Intl.NumberFormat('en-US').format(
                                      appliedCoupon.discountAmountToman,
                                    ),
                                  )}{' '}
                                  تومان
                                </span>
                              </p>
                            )}
                            <p className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                              <span>مبلغ قابل پرداخت</span>
                              <span className="tabular-nums" data-testid="checkout-net-amount">
                                {paymentMethod === 'MEMBERSHIP'
                                  ? '۰ تومان (کسر از اشتراک)'
                                  : `${toPersianDigits(
                                      new Intl.NumberFormat('en-US').format(
                                        appliedCoupon
                                          ? appliedCoupon.netAmountToman
                                          : (event?.priceToman ?? 0),
                                      ),
                                    )} تومان`}
                              </span>
                            </p>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              dir="ltr"
                              value={couponCode}
                              onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                              placeholder="کد تخفیف (مثلاً WELCOME20)"
                              className="field flex-1 font-mono text-xs uppercase"
                              data-testid="checkout-coupon-input"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={handleApplyCoupon}
                              className="whitespace-nowrap"
                              data-testid="apply-coupon-btn"
                            >
                              اعمال کد تخفیف
                            </Button>
                          </div>
                          {couponMessage && (
                            <p
                              className={`text-xs ${
                                appliedCoupon ? 'text-emerald-700' : 'text-red-700'
                              }`}
                              data-testid="coupon-feedback"
                            >
                              {couponMessage}
                            </p>
                          )}

                          <div className="space-y-2">
                            <p className="text-xs font-bold text-slate-700">روش پرداخت</p>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {event?.allowOnline !== false && (
                                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
                                  <input
                                    type="radio"
                                    name="paymentMethod"
                                    checked={paymentMethod === 'ONLINE'}
                                    onChange={() => setPaymentMethod('ONLINE')}
                                    data-testid="pay-online-radio"
                                  />
                                  <span>پرداخت آنلاین امن</span>
                                </label>
                              )}
                              {event?.allowCash !== false && (
                                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs">
                                  <input
                                    type="radio"
                                    name="paymentMethod"
                                    checked={paymentMethod === 'CASH'}
                                    onChange={() => setPaymentMethod('CASH')}
                                    data-testid="pay-cash-radio"
                                  />
                                  <span>پرداخت نقدی در محل</span>
                                </label>
                              )}
                            </div>

                            {activePasses.length > 0 && (
                              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                                <span className="flex items-center gap-2">
                                  <input
                                    type="radio"
                                    name="paymentMethod"
                                    checked={paymentMethod === 'MEMBERSHIP'}
                                    onChange={() => setPaymentMethod('MEMBERSHIP')}
                                    data-testid="pay-membership-radio"
                                  />
                                  <span>
                                    استفاده از اشتراک فعال: {activePasses[0].planNameFa}
                                  </span>
                                </span>
                                <span className="font-semibold text-emerald-800 tabular-nums">
                                  {activePasses[0].remainingCredits !== null
                                    ? `${toPersianDigits(String(activePasses[0].remainingCredits))} جلسه`
                                    : 'نامحدود'}
                                </span>
                              </label>
                            )}
                          </div>
                        </div>
                      )}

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
              </>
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
