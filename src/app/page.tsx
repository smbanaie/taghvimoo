import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'time-table.ir — زمان‌بندی و رزرو نوبت ساده',
  description:
    'صفحهٔ رزرو اختصاصی، ساعت کاری هفتگی، تقویم شمسی و یادآوری پیامکی — همه در یک جا.',
}

const FEATURES = [
  {
    testid: 'feature-booking-page',
    title: 'صفحهٔ پذیرایی عمومی و لینک اشتراک‌گذاری',
    description:
      'یک لینک بساز و هر جا که می‌خواهی به اشتراک بگذار؛ مشتری در چند ثانیه زمان خالی را انتخاب می‌کند.',
    icon: 'link',
  },
  {
    testid: 'feature-availability',
    title: 'ساعت کاری هفتگی با بازه‌های دلخواه',
    description:
      'برای هر روز هفته بازه‌های فعال تعیین کن و هر وقت لازم شد، موقتاً غیرفعالشان کن.',
    icon: 'clock',
  },
  {
    testid: 'feature-jalali',
    title: 'تقویم Jalali برای نمایش و ورودی تاریخ',
    description:
      'تاریخ‌ها به شمسی نمایش داده می‌شوند و انتخاب روز با تقویم آشنا برای کاربر ایرانی انجام می‌شود.',
    icon: 'calendar',
  },
  {
    testid: 'feature-sms-otp',
    title: 'احراز هویت با شماره همراه و OTP پیامکی',
    description:
      'ورود بدون رمز عبور؛ فقط شماره همراه و یک کد شش‌رقمی که پیامک می‌شود.',
    icon: 'shield',
  },
  {
    testid: 'feature-sms-notify',
    title: 'تأیید، لغو و تغییر زمان نوبت از طریق پیامک',
    description:
      'هر تغییری در نوبت، فوراً با پیامک به مشتری اطلاع داده می‌شود تا خبری از غیبت‌های ناخواسته نباشد.',
    icon: 'bell',
  },
  {
    testid: 'feature-rtl',
    title: 'رابط کاربری فارسی و راست به چپ (RTL)',
    description:
      'همهٔ صفحه‌ها، فرم‌ها و جدول‌ها از ابتدا برای فارسی و راست‌به‌چپ طراحی شده‌اند؛ نه ترجمهٔ دستی.',
    icon: 'globe',
  },
] as const

const STEPS = [
  {
    step: '۱',
    title: 'ثبت‌نام با شماره همراه',
    description:
      'شماره‌ات را وارد کن و کد پیامکی را بزن. حساب و صفحهٔ رزرو در همان لحظه آماده است.',
  },
  {
    step: '۲',
    title: 'ساعت کاری و رویدادها را تعیین کن',
    description:
      'بازه‌های هفتگی را مشخص کن و خدمت‌هایی مثل مشاوره یا پیگیری را با مدت دلخواه بساز.',
  },
  {
    step: '۳',
    title: 'لینک را به اشتراک بگذار',
    description:
      'لینک صفحهٔ رزرو را برای مشتری بفرست؛ زمان خالی انتخاب می‌شود و نوبت در داشبورد تو ثبت می‌شود.',
  },
]

const CHECKLIST = [
  'صفحهٔ رزرو زنده و قابل اشتراک‌گذاری',
  'ساعت کاری هفتگی برای هر روز',
  'تقویم شمسی و نمایش تاریخ فارسی',
  'یادآوری خودکار با پیامک',
  'لغو و تغییر زمان نوبت',
  'داشبورد مدیریت همهٔ نوبت‌ها',
]

const FAQ = [
  {
    question: 'برای شروع باید هزینه‌ای پرداخت کنم؟',
    answer:
      'نه. ساخت حساب و صفحهٔ رزرو رایگان است و برای شروع نیازی به کارت بانکی نداری.',
  },
  {
    question: 'تقویم شمسی است یا میلادی؟',
    answer:
      'همهٔ تاریخ‌ها به شمسی نمایش داده می‌شوند و انتخاب روز هم با تقویم شمسی انجام می‌شود.',
  },
  {
    question: 'چطور لینک رزرو را به اشتراک بگذارم؟',
    answer:
      'بعد از ساخت حساب، لینک اختصاصی صفحهٔ رزرو در داشبورد نمایش داده می‌شود؛ همان لینک را در پیامک، اینستاگرام یا سایت خودت قرار بده.',
  },
  {
    question: 'یادآوری پیامکی چطور کار می‌کند؟',
    answer:
      'پس از ثبت هر نوبت، پیامک تأیید برای مشتری ارسال می‌شود و در صورت لغو یا تغییر زمان هم پیامک جدید می‌رود.',
  },
]

function FeatureIcon({ name }: { name: string }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'h-5 w-5',
    'aria-hidden': true,
  }

  switch (name) {
    case 'link':
      return (
        <svg {...common}>
          <path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 1 0-7.07-7.07L11 4.93" />
          <path d="M14 11a5 5 0 0 0-7.07 0L4.8 13.12a5 5 0 1 0 7.07 7.07L13 19.07" />
        </svg>
      )
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      )
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      )
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      )
    case 'bell':
      return (
        <svg {...common}>
          <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
          <path d="M10.5 20a2 2 0 0 0 3 0" />
        </svg>
      )
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" />
        </svg>
      )
  }
}

function Check({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="m5 12 4.5 4.5L19 7" />
    </svg>
  )
}

function BookingPreview() {
  const events = [
    { title: 'مشاوره', duration: '۳۰ دقیقه' },
    { title: 'پیگیری', duration: '۱۵ دقیقه' },
  ]
  const days = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
  const dates = ['۹', '۱۰', '۱۱', '۱۲', '۱۳', '۱۴', '۱۵']

  return (
    <div aria-hidden className="relative mx-auto w-full max-w-md">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-blue-100/80 via-white to-amber-50 blur-2xl" />
      <div className="surface overflow-hidden">
        <div className="flex items-center gap-3 border-b border-slate-100 p-5">
          <div className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">
            م
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">میزبان نمونه</p>
            <p className="text-xs text-slate-500">صفحهٔ رزرو اختصاصی</p>
          </div>
          <span className="mr-auto rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
            فعال
          </span>
        </div>

        <div className="space-y-3 p-5">
          {events.map((event) => (
            <div
              key={event.title}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 p-3.5"
            >
              <div>
                <p className="text-sm font-semibold text-slate-900">{event.title}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                  <FeatureIcon name="clock" />
                  {event.duration}
                </p>
              </div>
              <span className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-white">
                انتخاب زمان
              </span>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 p-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600">آبان ۱۴۰۵</span>
            <span className="text-slate-400">زمان‌های آزاد</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {days.map((day) => (
              <span key={day} className="py-1 text-[11px] text-slate-400">
                {day}
              </span>
            ))}
            {dates.map((date, index) => (
              <span
                key={date}
                className={`rounded-lg py-1.5 text-[11px] font-medium ${
                  index === 2 || index === 4
                    ? 'bg-white text-primary shadow-sm ring-1 ring-primary/20'
                    : 'text-slate-600'
                }`}
              >
                {date}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function Page() {
  return (
    <div className="min-h-screen bg-white text-slate-900" data-testid="landing-page">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
              ت
            </span>
            <span className="text-base font-bold tracking-tight">
              time-table<span className="text-primary">.ir</span>
            </span>
          </a>

          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a className="transition hover:text-slate-900" href="#features">
              امکانات
            </a>
            <a className="transition hover:text-slate-900" href="#how">
              نحوهٔ کار
            </a>
            <a className="transition hover:text-slate-900" href="#faq">
              سوالات متداول
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a className="btn-ghost h-10 px-3" href="/auth">
              ورود
            </a>
            <a className="btn-primary h-10 px-4" href="/auth">
              شروع رایگان
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-slate-100">
          <div className="hero-grid pointer-events-none absolute inset-0 -z-10" />
          <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(70%_60%_at_50%_0%,rgba(37,99,235,0.12),transparent_75%)]" />

          <div className="container-page pb-20 pt-14 sm:pt-20">
            <div className="grid items-center gap-14 lg:grid-cols-[1.05fr_0.95fr]">
              <div className="text-center lg:text-right">
                <span className="pill mx-auto lg:mx-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  زمان‌بندی ساده، برای فارسی‌زبان‌ها
                </span>

                <p
                  className="mt-6 text-sm font-semibold tracking-[0.2em] text-slate-400"
                  data-testid="site-title"
                >
                  time-table.ir
                </p>

                <h1 className="mt-3 text-4xl font-extrabold leading-[1.3] text-balance sm:text-5xl sm:leading-[1.25]">
                  نوبت بگیر،
                  <span className="mt-1 block text-primary">وقتت را آزاد کن.</span>
                </h1>

                <p
                  className="mx-auto mt-5 max-w-xl text-base leading-8 text-slate-600 lg:mx-0"
                  data-testid="site-description"
                >
                  پلتفرم زمان‌بندی و رزرو نوبت برای کاربران فارسی‌زبان؛ با تقویم شمسی،
                  صفحهٔ رزرو اختصاصی و یادآوری پیامکی.
                </p>

                <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row lg:justify-start">
                  <a className="btn-primary h-12 px-6" href="/auth">
                    شروع رایگان
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="h-4 w-4 rotate-180"
                      aria-hidden
                    >
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </a>
                  <a
                    className="btn-secondary h-12 px-6"
                    href="/book/demo"
                    data-testid="book-demo-btn"
                  >
                    رزرو نمایشی
                  </a>
                </div>

                <p className="mt-3 text-xs text-slate-500">
                  بدون کارت بانکی · راه‌اندازی در چند دقیقه
                </p>
              </div>

              <BookingPreview />
            </div>

            <ul className="mt-16 grid grid-cols-2 gap-3 border-t border-slate-100 pt-8 text-sm font-medium text-slate-600 sm:grid-cols-4">
              {['تغییرات فارسی و RTL', 'تقویم شمسی', 'یادآوری پیامکی', 'لینک اختصاصی'].map(
                (item) => (
                  <li key={item} className="flex items-center gap-2">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    {item}
                  </li>
                ),
              )}
            </ul>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 bg-[#FAFAF8] py-20">
          <div className="container-page" data-testid="features-card">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">امکانات</p>
              <h2 className="mt-3 text-3xl font-bold text-balance sm:text-4xl">
                هر چیزی که برای رزرو نوبت لازم داری
              </h2>
              <p className="mt-4 text-slate-600">
                از ساخت صفحهٔ رزرو تا یادآوری پیامکی؛ همهٔ ابزارها در یک داشبورد ساده
                و فارسی جمع شده‌اند.
              </p>
            </div>

            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div
                  key={feature.testid}
                  data-testid={feature.testid}
                  className="surface group p-6 transition hover:-translate-y-0.5"
                >
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-white">
                    <FeatureIcon name={feature.icon} />
                  </span>
                  <h3 className="mt-5 text-base font-semibold leading-7 text-slate-900">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-slate-600">
                    {feature.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 py-20">
          <div className="container-page">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">نحوهٔ کار</p>
              <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
                از صفر تا اولین نوبت، در سه قدم
              </h2>
            </div>

            <ol className="mt-12 grid gap-4 md:grid-cols-3">
              {STEPS.map((step) => (
                <li key={step.step} className="surface p-6">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">
                    {step.step}
                  </span>
                  <h3 className="mt-5 text-base font-semibold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-slate-600">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Checklist */}
        <section className="bg-slate-900 py-20 text-white">
          <div className="container-page grid items-center gap-12 lg:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-300">
                آماده در چند دقیقه
              </p>
              <h2 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">
                در ۵ دقیقه، این‌ها را خواهی داشت
              </h2>
              <p className="mt-4 max-w-md leading-8 text-slate-300">
                بدون نصب، بدون تنظیمات پیچیده و بدون نیاز به طراح. حساب را بساز و
                همان روز اولین نوبت را بگیر.
              </p>
              <a
                className="mt-8 inline-flex h-12 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
                href="/auth"
              >
                شروع رایگان
              </a>
            </div>

            <ul className="grid gap-3 sm:grid-cols-2">
              {CHECKLIST.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-slate-200"
                >
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-500/20 text-blue-300">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 bg-[#FAFAF8] py-20">
          <div className="container-page">
            <div className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">سوالات متداول</p>
              <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
                قبل از شروع بدان
              </h2>
            </div>

            <div className="mx-auto mt-10 max-w-3xl space-y-3">
              {FAQ.map((item) => (
                <details
                  key={item.question}
                  className="group surface overflow-hidden p-0"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 text-sm font-semibold text-slate-900 marker:hidden">
                    {item.question}
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-500 transition group-open:rotate-45">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        className="h-3.5 w-3.5"
                        aria-hidden
                      >
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                    </span>
                  </summary>
                  <p className="border-t border-slate-100 px-6 py-5 text-sm leading-7 text-slate-600">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="py-20">
          <div className="container-page">
            <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-tr from-blue-700 via-blue-600 to-indigo-500 px-6 py-14 text-center text-white sm:px-12">
              <div className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-24 -right-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
              <h2 className="relative text-3xl font-bold sm:text-4xl">
                مشتری بعدی‌ات همین حالا دنبال زمان خالی است
              </h2>
              <p className="relative mx-auto mt-4 max-w-xl text-blue-50">
                صفحهٔ رزروت را بساز، لینکش را بفرست و بگذار تقویم کارهایت خودش پر شود.
              </p>
              <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <a
                  className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 sm:w-auto"
                  href="/auth"
                >
                  ساخت حساب رایگان
                </a>
                <a
                  className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-white/30 px-6 text-sm font-semibold text-white transition hover:bg-white/10 sm:w-auto"
                  href="/book/demo"
                >
                  دیدن یک صفحهٔ رزرو
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/70 bg-white py-12">
        <div className="container-page">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-sm font-bold text-white">
                  ت
                </span>
                <span className="text-base font-bold">
                  time-table<span className="text-primary">.ir</span>
                </span>
              </div>
              <p className="mt-4 max-w-xs text-sm leading-7 text-slate-600">
                زمان‌بندی و رزرو نوبت ساده، فارسی و راست‌به‌چپ برای متخصصان و
                کسب‌وکارهای ایرانی.
              </p>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-900">محصول</p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                <li>
                  <a className="hover:text-slate-900" href="/book/demo">
                    صفحهٔ رزرو
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="/auth">
                    ورود
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="/dashboard">
                    داشبورد
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-900">امکانات</p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                <li>
                  <a className="hover:text-slate-900" href="#features">
                    ساعت کاری هفتگی
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="#features">
                    تقویم شمسی
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="#features">
                    یادآوری پیامکی
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-900">پشتیبانی</p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                <li>
                  <a className="hover:text-slate-900" href="#faq">
                    سوالات متداول
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="#how">
                    راهنمای شروع
                  </a>
                </li>
                <li>
                  <a className="hover:text-slate-900" href="/auth">
                    تماس با ما
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-500 sm:flex-row">
            <p>© ۱۴۰۵ time-table.ir — همهٔ حقوق محفوظ است.</p>
            <p>ساخته‌شده برای فارسی‌زبان‌ها</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
