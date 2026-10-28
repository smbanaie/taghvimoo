export default function Page() {
  return (
    <div className="max-w-2xl mx-auto p-6 text-right">
      <h1 className="text-3xl font-bold mb-4">time-table.ir</h1>
      <p className="text-muted-foreground mb-8">
        پلتفرم زمان‌بندی و رزرو نوبت حرفه‌ای برای کاربران فارسی‌زبان.
      </p>

      <div className="card p-6 border rounded-lg mb-8">
        <h2 className="text-xl font-semibold mb-3">ویژگی‌های اصلی</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>رابط کاربری فارسی و راست به چپ (RTL)</li>
          <li>تقویم Jalali برای نمایش و ورودی تاریخ</li>
          <li>احراز هویت با شماره همراه و OTP پیامکی</li>
          <li>صفحهٔ پذیرایی عمومی و لینک اشتراک‌گذاری</li>
          <li>تأیید، لغو و تغییر زمان نوبت از طریق پیامک</li>
        </ul>
      </div>

      <div className="card p-6 border rounded-lg">
        <h2 className="text-xl font-semibold mb-3">مراحل پیش‌رو</h2>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>فاز ۱: reçutTranslator وافزودن تقویم Jalali</li>
          <li>فاز ۲: احراز هویت پیامکی (OTP)</li>
          <li>فاز ۳: اعلان‌های پیامکی نوبت</li>
        </ol>
      </div>
    </div>
  )
}
