// src/app/api/v1/reports/monthly/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getBusinessMonthlyManagementReport } from '@/lib/reports/monthly'

export const dynamic = 'force-dynamic'

function safeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '').replace(/"/g, '""')
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${neutralized}"`
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: 'برای دسترسی به گزارش‌های ماهانه باید وارد شوید.' },
      { status: 401 },
    )
  }

  const sp = req.nextUrl.searchParams
  const businessId = sp.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }

  const monthsParam = parseInt(sp.get('months') || '6', 10)
  const months = Number.isFinite(monthsParam) ? monthsParam : 6

  const result = await getBusinessMonthlyManagementReport({
    businessId,
    userId: session.id,
    months,
    branchId: sp.get('branchId')?.trim() || null,
    staffMemberId: sp.get('staffMemberId')?.trim() || null,
  })

  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  if (sp.get('format') === 'csv') {
    const header = [
      'ماه شمسی',
      'کد ماه',
      'مشتریان جدید (ثبت‌نام)',
      'عضویت‌های جدید باشگاه',
      'کل نوبت‌ها',
      'تاییدشده',
      'لغو یا ردشده',
      'نرخ لغو (٪)',
      'درآمد ناخالص (تومان)',
      'تخفیف (تومان)',
      'درآمد خالص (تومان)',
      'آنلاین (تومان)',
      'نقدی (تومان)',
      'کارمزد پایه ۱٪ (تومان)',
      'تخفیف کارمزد پلتفرم (تومان)',
      'کارمزد خالص کسری (تومان)',
      'سهم خالص کسب‌وکار (تومان)',
      'تسویه درخواستی (تومان)',
    ].join(',')

    const lines = result.months.map((r) =>
      [
        safeCsvCell(r.monthLabelFa),
        safeCsvCell(r.monthKey),
        safeCsvCell(r.newCustomersCount),
        safeCsvCell(r.newMembershipsCount),
        safeCsvCell(r.totalBookings),
        safeCsvCell(r.confirmedBookings),
        safeCsvCell(r.cancelledBookings + r.rejectedBookings),
        safeCsvCell(r.cancellationRatePct),
        safeCsvCell(r.grossRevenueToman),
        safeCsvCell(r.discountToman),
        safeCsvCell(r.netRevenueToman),
        safeCsvCell(r.onlineRevenueToman),
        safeCsvCell(r.cashRevenueToman),
        safeCsvCell(r.basePlatformFeeToman),
        safeCsvCell(r.platformFeeDiscountToman),
        safeCsvCell(r.platformFee1PctToman),
        safeCsvCell(r.merchantNetToman),
        safeCsvCell(r.payoutRequestedToman),
      ].join(','),
    )

    const csvBody = '\uFEFF' + [header, ...lines].join('\r\n')
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="monthly-report-${businessId}.csv"`,
      },
    })
  }

  return NextResponse.json(result)
}
