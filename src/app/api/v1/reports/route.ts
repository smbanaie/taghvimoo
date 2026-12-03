// src/app/api/v1/reports/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth/session'
import { getBusinessAnalyticsReport } from '@/lib/finance/repository'

function safeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '').replace(/"/g, '""')
  // Prevent CSV formula injection in Excel
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
  return `"${neutralized}"`
}

export async function GET(req: NextRequest) {
  const session = getSessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: 'برای دسترسی به گزارش‌ها باید وارد شوید.' }, { status: 401 })
  }

  const sp = req.nextUrl.searchParams
  const businessId = sp.get('businessId')?.trim()
  if (!businessId) {
    return NextResponse.json({ error: 'شناسهٔ کسب‌وکار الزامی است.' }, { status: 400 })
  }

  const fromRaw = sp.get('from')?.trim()
  const toRaw = sp.get('to')?.trim()
  const fromDate = fromRaw ? new Date(fromRaw) : null
  const toDate = toRaw ? new Date(toRaw) : null

  if (fromDate && isNaN(fromDate.getTime())) {
    return NextResponse.json({ error: 'تاریخ شروع نامعتبر است.' }, { status: 400 })
  }
  if (toDate && isNaN(toDate.getTime())) {
    return NextResponse.json({ error: 'تاریخ پایان نامعتبر است.' }, { status: 400 })
  }

  const report = await getBusinessAnalyticsReport({
    businessId,
    userId: session.id,
    fromDate,
    toDate,
    branchId: sp.get('branchId')?.trim() || null,
    staffMemberId: sp.get('staffMemberId')?.trim() || null,
  })

  if ('error' in report) {
    return NextResponse.json({ error: report.error }, { status: report.status })
  }

  if (sp.get('format') === 'csv') {
    const header = [
      'شناسه نوبت',
      'تاریخ شمسی',
      'خدمت',
      'متخصص',
      'نام متقاضی',
      'تلفن',
      'وضعیت',
      'روش پرداخت',
      'وضعیت پرداخت',
      'مبلغ کل (تومان)',
      'تخفیف (تومان)',
      'مبلغ نهایی (تومان)',
      'کارمزد پایه ۱٪ (تومان)',
      'تخفیف کارمزد پلتفرم (تومان)',
      'کارمزد خالص کسری (تومان)',
    ].join(',')

    const lines = report.rows.map((r) =>
      [
        safeCsvCell(r.id),
        safeCsvCell(r.jalaliDateFa),
        safeCsvCell(r.eventTitle),
        safeCsvCell(r.staffName || 'عمومی'),
        safeCsvCell(r.attendeeName),
        safeCsvCell(r.attendeePhone),
        safeCsvCell(r.status),
        safeCsvCell(r.paymentMethod),
        safeCsvCell(r.paymentStatus),
        safeCsvCell(r.grossAmountToman),
        safeCsvCell(r.discountAmountToman),
        safeCsvCell(r.netAmountToman),
        safeCsvCell(r.basePlatformFeeToman),
        safeCsvCell(r.platformFeeDiscountToman),
        safeCsvCell(r.platformFeeToman),
      ].join(','),
    )

    const csvBody = '\uFEFF' + [header, ...lines].join('\r\n')
    return new NextResponse(csvBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="report-${businessId}.csv"`,
      },
    })
  }

  return NextResponse.json(report)
}
