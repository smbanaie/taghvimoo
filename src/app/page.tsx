export default function Page() {
  return (
    <div className="max-w-2xl mx-auto p-6 text-right" data-testid="landing-page">
      <h1 className="text-3xl font-bold mb-4" data-testid="site-title">
        time-table.ir
      </h1>
      <p className="text-muted-foreground mb-8" data-testid="site-description">
        پلتفرم زمان‌بندی و رزرو نوبت حرفه‌ای برای کاربران فارسی‌زبان.
      </p>

      <div className="card p-6 border rounded-lg mb-8" data-testid="features-card">
        <h2 className="text-xl font-semibold mb-3" data-testid="features-title">
          ویژگی‌های اصلی
        </h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li data-testid="feature-rtl">
            رابط کاربری فارسی و راست به چپ (RTL)
          </li>
          <li data-testid="feature-jalali">
            تقویم Jalali برای نمایش و ورودی تاریخ
          </li>
          <li data-testid="feature-sms-otp">
            احراز هویت با شماره همراه و OTP پیامکی
          </li>
          <li data-testid="feature-booking-page">
            صفحهٔ پذیرایی عمومی و لینک اشتراک‌گذاری
          </li>
          <li data-testid="feature-sms-notify">
            تأیید، لغو و تغییر زمان نوبت از طریق پیامک
          </li>
        </ul>
      </div>

      <div className="card p-6 border rounded-lg" data-testid="roadmap-card">
        <h2 className="text-xl font-semibold mb-3" data-testid="roadmap-title">
          مراحل پیش‌رو
        </h2>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li data-testid="roadmap-phase-1">
            فاز ۱: Localization وافزودن تقویم Jalali
          </li>
          <li data-testid="roadmap-phase-2">
            فاز ۲: احراز هویت پیامکی (OTP)
          </li>
          <li data-testid="roadmap-phase-3">
            فاز ۳: اعلان‌های پیامکی نوبت
          </li>
        </ol>
      </div>

      <div className="mt-8" data-testid="booking-section">
        <a
          href="/book/demo"
          className="btn btn-primary"
          data-testid="book-demo-btn"
        >
          رزرو نمایشی
        </a>
      </div>
    </div>
  )
}
