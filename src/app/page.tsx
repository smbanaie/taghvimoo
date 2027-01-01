// src/app/page.tsx
import {
  CalendarCheck,
  Clock,
  Globe,
  Layers,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react'
import { searchPublicBusinesses } from '@/lib/tenants/repository'
import { MarketplaceSearch } from '@/components/marketplace/MarketplaceSearch'
import { fa } from '@/lib/translations/fa'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const initialBusinesses = await searchPublicBusinesses({ limit: 12 })

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-slate-900" data-testid="landing-page">
      {/* Top Bar — 3-Zone Contract: Clean Wordmark | Links | Primary CTA */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/90 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-lg font-bold tracking-tight" data-testid="site-title">
              time-table.ir
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex">
            <a href="#marketplace" className="whitespace-nowrap transition hover:text-slate-900">
              جستجوی مراکز
            </a>
            <a href="#features" className="whitespace-nowrap transition hover:text-slate-900">
              امکانات پلتفرم
            </a>
            <a href="/book/demo" className="whitespace-nowrap transition hover:text-slate-900">
              رزرو دمو
            </a>
            <a href="/account" className="whitespace-nowrap transition hover:text-slate-900">
              نوبت‌های من
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <a
              href="/auth"
              className="hidden text-sm font-medium text-slate-600 transition hover:text-slate-900 sm:inline-block"
            >
              ورود
            </a>
            <a
              href="/onboarding"
              className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:bg-primary/90 sm:text-sm"
            >
              {fa.marketplace.startBusinessCta}
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero + Marketplace Discovery */}
        <section className="relative overflow-hidden border-b border-slate-200/70 bg-gradient-to-b from-white via-[#FAFAF8] to-[#F3F4F6]/60">
          <div className="container-page py-12 sm:py-16 lg:py-20">
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-xs font-semibold tracking-wide text-primary">
                {fa.marketplace.heroEyebrow}
              </p>

              <h1
                className="mt-4 font-extrabold leading-[1.2] text-slate-900 text-balance"
                style={{ fontSize: 'clamp(1.95rem, 3.6vw, 3.15rem)' }}
              >
                {fa.marketplace.heroSlogan}
              </h1>

              <p
                className="mx-auto mt-5 max-w-2xl text-base leading-8 text-slate-600 sm:text-lg"
                data-testid="site-description"
              >
                پلتفرم زمان‌بندی و رزرو نوبت برای کسب‌وکارها و متخصصان فارسی‌زبان — با صفحهٔ
                اختصاصی، نوبت‌دهی هم‌زمان پرسنل، فرم نیازسنجی پیش از رزرو و تقویم دقیق شمسی.
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <a
                  href="/onboarding"
                  className="inline-flex h-12 items-center justify-center rounded-xl bg-primary px-7 text-sm font-semibold text-white transition hover:bg-primary/90"
                >
                  {fa.marketplace.startBusinessCta}
                </a>
                <a
                  href="/book/demo"
                  data-testid="book-demo-btn"
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  مشاهدهٔ صفحهٔ رزرو نمونه
                </a>
              </div>
            </div>

            <div className="mt-12">
              <MarketplaceSearch initialBusinesses={initialBusinesses} />
            </div>
          </div>
        </section>

        {/* Core Platform Capabilities — Asymmetric Editorial Bento Grid */}
        <section id="features" className="container-page py-16 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-primary">معماری نوبت‌دهی پیشرفته</p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">
              ابزارهای دقیق برای مدیریت شعبه‌ها، متخصصان و پذیرش مشتریان
            </h2>
          </div>

          <div
            className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-6"
            data-testid="features-card"
          >
            {/* Primary wide capability */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 md:col-span-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>۰۱. مدیریت چندمتخصص و چندشعبه</span>
                <Users className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                نوبت‌دهی هم‌زمان آرایشگران، پزشکان و مشاوران در یک ساعت
              </h3>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                هر کلینیک یا سالن می‌تواند چندین شعبه و متخصص با ساعات کاری مستقل تعریف کند.
                مشتری یا متخصص دلخواه خود را انتخاب می‌کند یا گزینهٔ «اولین متخصص آزاد» را
                برمی‌گزیند.
              </p>
            </div>

            <div
              className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 md:col-span-2"
              data-testid="feature-jalali"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>۰۲. تقویم بومی</span>
                <CalendarCheck className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                تقویم Jalali برای نمایش و ورودی تاریخ
              </h3>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                شروع هفته از شنبه تا جمعه، نمایش روزهای تعطیل رسمی و محاسبه دقیق اسلات‌ها به
                وقت تهران.
              </p>
            </div>

            <div
              className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 md:col-span-2"
              data-testid="feature-rtl"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>۰۳. تجربه راست‌به‌چپ</span>
                <Globe className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                رابط کاربری فارسی و راست به چپ (RTL)
              </h3>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                طراحی استاندارد فارسی با فونت وزیرمتن، لینک اختصاصی برای هر کسب‌وکار و انتخاب
                انتشار عمومی یا خصوصی.
              </p>
            </div>

            <div
              className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 md:col-span-2"
              data-testid="feature-sms-otp"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>۰۴. ورود و اطلاع‌رسانی</span>
                <Smartphone className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                احراز هویت با شماره همراه و OTP پیامکی
              </h3>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                ورود بدون رمز عبور با کد یک‌بارمصرف پیامکی و ارسال خودکار پیامک تایید، تغییر زمان و
                لغو نوبت.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-6 sm:p-7 md:col-span-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                <span>۰۵. پذیرش و فرم اختصاصی</span>
                <Layers className="h-5 w-5 text-primary" aria-hidden />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                فرم اطلاعات پیش از رزرو و صف تایید مدیر
              </h3>
              <p className="mt-2 text-sm leading-7 text-slate-600">
                دریافت نیازسنجی فنی یا شرح حال بیمار پیش از رزرو و امکان قرار دادن خدمات حساس در
                صف تایید مدیر.
              </p>
            </div>
          </div>

          {/* Transparent Pricing / 1% model strip */}
          <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-4">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  ساخت صفحهٔ اختصاصی رایگان — کارمزد شفاف فقط ۱٪ بر خدمات پولی
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  بدون هزینه اشتراک ثابت برای شروع. پرداخت آنلاین یا نقدی و مدیریت باشگاه‌ها با
                  ظرفیت کلاسی.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <a
                href="/onboarding"
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm"
              >
                ساخت صفحه اختصاصی
              </a>
              <a
                href="/dashboard"
                className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:text-sm"
              >
                ورود به داشبورد
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 bg-white py-10">
        <div className="container-page flex flex-col items-center justify-between gap-4 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Clock className="h-4 w-4 text-primary" aria-hidden />
            <span>time-table.ir — سامانه هوشمند زمان‌بندی و نوبت‌دهی فارسی</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <a href="/book/demo" className="hover:text-slate-900">
              رزرو دمو
            </a>
            <a href="/onboarding" className="hover:text-slate-900">
              ثبت کسب‌وکار
            </a>
            <a href="/account/inbox" className="hover:text-slate-900">
              پیام‌ها
            </a>
            <a href="/dashboard" className="hover:text-slate-900">
              پنل مدیریت
            </a>
            <a href="/admin" className="hover:text-slate-900">
              مدیریت کل
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}
