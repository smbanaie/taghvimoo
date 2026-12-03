// src/app/api/v1/admin/reports/monthly/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest, isSuperAdminSession } from '@/lib/auth/session'
import { getPlatformMonthlyManagementReport } from '@/lib/reports/monthly'

export const dynamic = 'force-dynamic'

function safeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '').replace(/"/g, '""')
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${neutralized}"`
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی باید وارد شوید.' }, { status: 401 })
  }
  if (!isSuperAdminSession(session)) {
    return NextResponse.json(
      { error: 'این گزارش فقط برای مدیر ارشد پلتفرم در دسترس است.' },
      { status: 403 },
    )
  }

  const sp = req.nextUrl.searchParams
  const monthsParam = parseInt(sp.get('months') || '6', 10)
  const months = Number.isFinite(monthsParam) ? monthsParam : 6

  const result = await getPlatformMonthlyManagementReport(months)

  if (sp.get('format') === 'csv') {
    const header = [
      'ماه شمسی',
      'کد ماه',
      'ثبت‌نام کاربران جدید',
      'ثبت‌نام کسب‌وکارهای جدید',
      'عضویت‌های جدید باشگاه',
      'کل نوبت‌ها',
      'نوبت‌های تاییدشده',
      'لغو و ردشده',
      'نرخ لغو (٪)',
      'حجم ناخالص (تومان)',
      'درآمد خالص (تومان)',
      'کارمزد پایه ۱٪ (تومان)',
      'تخفیف کارمزد پلتفرم (تومان)',
      'کارمزد خالص کسری (تومان)',
    ].join(',')

    const lines = result.months.map((r) =>
      [
        safeCsvCell(r.monthLabelFa),
        safeCsvCell(r.monthKey),
        safeCsvCell(r.newUsersCount),
        safeCsvCell(r.newBusinessesCount),
        safeCsvCell(r.newMembershipsCount),
        safeCsvCell(r.totalBookings),
        safeCsvCell(r.confirmedBookings),
        safeCsvCell(r.cancelledOrRejectedBookings),
        safeCsvCell(r.cancellationRatePct),
        safeCsvCell(r.grossRevenueToman),
        safeCsvCell(r.netRevenueToman),
        safeCsvCell(r.basePlatformFeeToman),
        safeCsvCell(r.platformFeeDiscountToman),
        safeCsvCell(r.platformFee1PctToman),
      ].join(','),
    )

    const csvBody = '\uFEFF' + [header, ...lines].join('\r\n')
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="platform-monthly-report.csv"',
      },
    })
  }

  return NextResponse.json(result)
}
