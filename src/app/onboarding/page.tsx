// src/app/onboarding/page.tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Building2, Check, Globe, Lock, MapPin, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import {
  BUSINESS_CATEGORIES,
  IRAN_CITIES,
  PRESET_HEADER_THEMES,
  normalizeSlug,
} from '@/lib/tenants/presets'
import { fa } from '@/lib/translations/fa'

export default function OnboardingPage() {
  const router = useRouter()
  const [session, setSession] = useState<SessionUser | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugEdited, setSlugEdited] = useState(false)
  const [categoryId, setCategoryId] = useState('salon')
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(true)

  const [branchName, setBranchName] = useState('شعبهٔ مرکزی')
  const [city, setCity] = useState('تهران')
  const [neighborhood, setNeighborhood] = useState('')
  const [address, setAddress] = useState('')
  const [branchPhone, setBranchPhone] = useState('')

  const [headerType, setHeaderType] = useState<'PRESET' | 'CUSTOM'>('PRESET')
  const [presetThemeId, setPresetThemeId] = useState('salon-warm')
  const [headerImageUrl, setHeaderImageUrl] = useState<string | null>(null)
  const [requiresApprovalDefault, setRequiresApprovalDefault] = useState(false)

  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [createdSlug, setCreatedSlug] = useState<string | null>(null)

  useEffect(() => {
    fetchCurrentSession().then((user) => {
      setSession(user)
      setCheckingSession(false)
    })
  }, [])

  const handleCategoryChange = (catId: string) => {
    setCategoryId(catId)
    const found = BUSINESS_CATEGORIES.find((c) => c.id === catId)
    if (found && headerType === 'PRESET') {
      setPresetThemeId(found.defaultPresetThemeId)
    }
  }

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/v1/uploads/header', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در آپلود تصویر.')
        return
      }
      setHeaderImageUrl(data.url)
      setHeaderType('CUSTOM')
    } catch {
      setError('خطا در ارسال فایل.')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!session) {
      router.push('/auth')
      return
    }
    setSubmitting(true)
    setError(null)

    try {
      const res = await fetch('/api/v1/businesses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name,
          slug: normalizeSlug(slug),
          categoryId,
          description,
          isPublic,
          headerType,
          headerImageUrl: headerType === 'CUSTOM' ? headerImageUrl : null,
          presetThemeId,
          requiresApprovalDefault,
          branchName,
          city,
          neighborhood,
          address,
          branchPhone,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت کسب‌وکار.')
        return
      }
      setCreatedSlug(data.business.slug)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="container-page flex h-16 items-center justify-between">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>
          <div className="flex items-center gap-3 text-xs font-medium">
            <a href="/" className="text-slate-600 hover:text-slate-900">
              صفحهٔ اصلی
            </a>
            <a href="/dashboard" className="text-primary hover:underline">
              داشبورد
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {!checkingSession && !session ? (
          <div className="surface p-8 text-center">
            <Building2 className="mx-auto h-10 w-10 text-primary" aria-hidden />
            <h1 className="mt-4 text-xl font-bold text-slate-900">
              برای راه‌اندازی صفحهٔ کسب‌وکار وارد شوید
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              ابتدا با شماره همراه خود وارد شوید تا کسب‌وکار و شعبه‌های شما به حساب کاربریتان متصل
              شود.
            </p>
            <Button className="mt-6" onClick={() => router.push('/auth')}>
              ورود با شماره همراه
            </Button>
          </div>
        ) : createdSlug ? (
          <div className="surface p-8 text-center" data-testid="onboarding-success">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Check className="h-6 w-6" aria-hidden />
            </span>
            <h1 className="mt-4 text-2xl font-bold text-slate-900">
              صفحهٔ رزرو کسب‌وکار شما ساخته شد
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              لینک اختصاصی زیر را در بایو اینستاگرام، تلگرام یا وب‌سایت خود قرار دهید:
            </p>
            <div
              dir="ltr"
              className="mx-auto mt-4 max-w-md rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-sm font-semibold text-primary"
            >
              time-table.ir/{createdSlug}
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <a
                href={`/${createdSlug}`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary/90"
              >
                مشاهدهٔ صفحهٔ عمومی رزرو
              </a>
              <a
                href="/dashboard/businesses"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                مدیریت شعبه‌ها و پرسنل
              </a>
            </div>
          </div>
        ) : (
          <div className="surface p-6 sm:p-8">
            <div className="border-b border-slate-100 pb-5">
              <p className="text-xs font-semibold text-primary">راه‌اندازی سریع</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{fa.onboarding.title}</h1>
              <p className="mt-1 text-sm text-slate-500">{fa.onboarding.subtitle}</p>

              <div className="mt-5 grid grid-cols-3 gap-2 text-xs">
                {[
                  { num: 1, title: '۱. مشخصات و آدرس' },
                  { num: 2, title: '۲. شعبه و موقعیت' },
                  { num: 3, title: '۳. هدر و قوانین رزرو' },
                ].map((s) => (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => setStep(s.num as 1 | 2 | 3)}
                    className={`rounded-xl border px-3 py-2 text-center font-semibold transition ${
                      step === s.num
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div
                data-testid="onboarding-error"
                className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className="field-label">{fa.onboarding.businessNameLabel}</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value)
                        if (!slugEdited) {
                          setSlug(normalizeSlug(e.target.value))
                        }
                      }}
                      placeholder="مثلاً: کلینیک دندانپزشکی پارسیان"
                      className="field"
                      data-testid="onboarding-name-input"
                      required
                    />
                  </div>

                  <div>
                    <label className="field-label">{fa.onboarding.slugLabel}</label>
                    <div className="flex items-center gap-2" dir="ltr">
                      <span className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-500">
                        time-table.ir/
                      </span>
                      <input
                        type="text"
                        value={slug}
                        onChange={(e) => {
                          setSlugEdited(true)
                          setSlug(normalizeSlug(e.target.value))
                        }}
                        placeholder="parsian-dental"
                        className="field font-mono text-left"
                        data-testid="onboarding-slug-input"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="field-label">{fa.onboarding.categoryLabel}</label>
                    <select
                      value={categoryId}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="field"
                      data-testid="onboarding-category-select"
                    >
                      {BUSINESS_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameFa} — {c.shortDescription}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="field-label">{fa.onboarding.descriptionLabel}</label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={3}
                      placeholder="معرفی خدمات، تجربه تیم و نکات مهم برای مراجعه‌کنندگان..."
                      className="field h-auto py-2.5"
                    />
                  </div>

                  <div className="space-y-2 pt-2">
                    <label className="field-label">نحوهٔ انتشار در پلتفرم</label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setIsPublic(true)}
                        data-testid="visibility-public-btn"
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-right transition ${
                          isPublic
                            ? 'border-primary bg-primary/5 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <Globe className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                        <div>
                          <p className="text-xs font-bold">{fa.onboarding.visibilityPublic}</p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            مناسب جذب مشتریان جدید از طریق جستجوی شهر و دسته‌بندی.
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsPublic(false)}
                        data-testid="visibility-private-btn"
                        className={`flex items-start gap-3 rounded-xl border p-3.5 text-right transition ${
                          !isPublic
                            ? 'border-primary bg-primary/5 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        <Lock className="mt-0.5 h-5 w-5 shrink-0 text-slate-700" aria-hidden />
                        <div>
                          <p className="text-xs font-bold">{fa.onboarding.visibilityPrivate}</p>
                          <p className="mt-1 text-[11px] text-slate-500">
                            در نتایج جستجو نمایش داده نمی‌شود؛ فقط با لینک مستقیم باز است.
                          </p>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button
                      type="button"
                      onClick={() => {
                        if (!name.trim() || !slug.trim()) {
                          setError('نام کسب‌وکار و آدرس اختصاصی الزامی هستند.')
                          return
                        }
                        setError(null)
                        setStep(2)
                      }}
                    >
                      مرحله بعد
                    </Button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <MapPin className="h-4 w-4 text-primary" aria-hidden />
                    {fa.onboarding.branchTitle}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="field-label">نام شعبه</label>
                      <input
                        type="text"
                        value={branchName}
                        onChange={(e) => setBranchName(e.target.value)}
                        className="field"
                        required
                      />
                    </div>
                    <div>
                      <label className="field-label">{fa.onboarding.cityLabel}</label>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="field"
                      >
                        {IRAN_CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="field-label">{fa.onboarding.neighborhoodLabel}</label>
                      <input
                        type="text"
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        placeholder="مثلاً: ونک، سعادت‌آباد، مرداویج"
                        className="field"
                      />
                    </div>
                    <div>
                      <label className="field-label">شماره تماس شعبه</label>
                      <input
                        type="text"
                        value={branchPhone}
                        onChange={(e) => setBranchPhone(e.target.value)}
                        placeholder="۰۲۱۸۸۰۰۰۰۰۰"
                        className="field text-right"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="field-label">{fa.onboarding.addressLabel}</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="نشانی دقیق یا ذکر جلسه آنلاین"
                      className="field"
                    />
                  </div>
                  <div className="flex justify-between pt-2">
                    <Button type="button" variant="outline" onClick={() => setStep(1)}>
                      قبلی
                    </Button>
                    <Button type="button" onClick={() => setStep(3)}>
                      مرحله بعد
                    </Button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <label className="field-label">{fa.onboarding.headerStepTitle}</label>
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4">
                      <label className="flex cursor-pointer items-center justify-center gap-2 text-xs font-semibold text-primary">
                        <Upload className="h-4 w-4" aria-hidden />
                        {uploading ? 'در حال آپلود...' : fa.onboarding.uploadHeaderLabel}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadFile}
                          className="hidden"
                        />
                      </label>
                      {headerType === 'CUSTOM' && headerImageUrl && (
                        <div className="relative mt-3 h-36 w-full overflow-hidden rounded-xl border border-slate-200">
                          <Image
                            src={headerImageUrl}
                            alt="هدر سفارشی"
                            fill
                            sizes="600px"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <p className="field-label">{fa.onboarding.presetHeaderLabel}</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {PRESET_HEADER_THEMES.map((preset) => {
                        const selected = headerType === 'PRESET' && presetThemeId === preset.id
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setHeaderType('PRESET')
                              setPresetThemeId(preset.id)
                            }}
                            className={`overflow-hidden rounded-xl border text-right transition ${
                              selected
                                ? 'border-primary ring-2 ring-primary/20'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className={`relative h-24 w-full bg-gradient-to-br ${preset.gradientClass}`}>
                              {preset.imageUrl && (
                                <Image
                                  src={preset.imageUrl}
                                  alt={preset.nameFa}
                                  fill
                                  sizes="300px"
                                  referrerPolicy="no-referrer"
                                  className="object-cover"
                                />
                              )}
                            </div>
                            <p className="px-3 py-2 text-xs font-semibold text-slate-800">
                              {preset.nameFa}
                            </p>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={requiresApprovalDefault}
                      onChange={(e) => setRequiresApprovalDefault(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-primary"
                    />
                    رزروها به‌صورت پیش‌فرض پس از تایید من قطعی شوند (صف تایید)
                  </label>

                  <div className="flex justify-between pt-2">
                    <Button type="button" variant="outline" onClick={() => setStep(2)}>
                      قبلی
                    </Button>
                    <Button
                      type="submit"
                      disabled={submitting}
                      data-testid="onboarding-submit-btn"
                    >
                      {submitting ? 'در حال ایجاد...' : fa.onboarding.completeButton}
                    </Button>
                  </div>
                </div>
              )}
            </form>
          </div>
        )}
      </main>
    </div>
  )
}
