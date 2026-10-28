import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'time-table.ir — پلتفرم زمان‌بندی',
  description: 'پلتفرم زمان‌بندی و رزرو نوبت برای کاربران فارسی‌زبان با تقویم Jalali و رابط راست به چپ',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fa" dir="rtl" className="scroll-smooth">
      <body>{children}</body>
    </html>
  )
}
