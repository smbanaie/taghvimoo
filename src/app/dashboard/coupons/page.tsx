// src/app/dashboard/coupons/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Plus, Power, Ticket } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { JalaliDatePicker } from '@/components/ui/jalali-date-picker'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

interface BusinessItem {
  id: string
  name: string
}

interface CouponItem {
  id: string
  code: string
  discountType: 'PERCENT' | 'FIXED'
  discountValue: number
  maxUses: number | null
  usedCount: number
  perUserLimit: number
  minAmountToman: number
  validUntil: string | null
  isActive: boolean
}

function formatNum(n: number): string {
  return toPersianDigits(new Intl.NumberFormat('en-US').format(n))
}

export default function CouponsDashboardPage() {
  const [businesses, setBusinesses] = useState<BusinessItem[]>([])
  const [selectedBusinessId, setSelectedBusinessId] = useState('')
  const [coupons, setCoupons] = useState<CouponItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [code, setCode] = useState('')
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FIXED'>('PERCENT')
  const [discountValue, setDiscountValue] = useState('20')
  const [maxUses, setMaxUses] = useState('50')
  const [minAmountToman, setMinAmountToman] = useState('0')
  const [validUntilDate, setValidUntilDate] = useState<Date | null>(null)

  const loadCoupons = useCallback(async (bizId: string) => {
    if (!bizId) return
    const res = await fetch(`/api/v1/coupons?businessId=${encodeURIComponent(bizId)}`, {
      credentials: 'include',
    })
    const data = await res.json()
    if (res.ok) {
      setCoupons(Array.isArray(data.coupons) ? data.coupons : [])
    }
  }, [])

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        const list: BusinessItem[] = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBusinessId(list[0].id)
          loadCoupons(list[0].id)
        }
      })
      .finally(() => setLoading(false))
  }, [loadCoupons])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBusinessId) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId: selectedBusinessId,
          code: code.trim().toUpperCase(),
          discountType,
          discountValue: Number(discountValue) || 10,
          maxUses: maxUses ? Number(maxUses) : null,
          minAmountToman: Number(minAmountToman) || 0,
          validUntil: validUntilDate ? validUntilDate.toISOString() : null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ایجاد کد تخفیف.')
        return
      }
      setCode('')
      setValidUntilDate(null)
      setNotice('کد تخفیف با موفقیت ایجاد شد.')
      await loadCoupons(selectedBusinessId)
    } catch {
      setError('خطا در اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (coupon: CouponItem) => {
    const res = await fetch(`/api/v1/coupons/${coupon.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ isActive: !coupon.isActive }),
    })
    if (res.ok) {
      loadCoupons(selectedBusinessId)
    }
  }

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">کمپین‌ها و تخفیف مشتریان</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.coupons.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.coupons.subtitle}</p>
        </div>
        {businesses.length > 0 && (
          <select
            value={selectedBusinessId}
            onChange={(e) => {
              setSelectedBusinessId(e.target.value)
              loadCoupons(e.target.value)
            }}
            className="field max-w-xs"
            data-testid="coupons-business-select"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center text-sm text-slate-600">
          ابتدا یک کسب‌وکار راه‌اندازی کنید.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <form onSubmit={handleCreate} className="surface h-fit space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              ایجاد کد تخفیف
            </h2>
            <div>
              <label className="field-label">کد تخفیف (لاتین)</label>
              <input
                type="text"
                required
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="SPRING25"
                className="field font-mono uppercase"
                data-testid="coupon-code-create-input"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">نوع تخفیف</label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'FIXED')}
                  className="field"
                >
                  <option value="PERCENT">درصدی (%)</option>
                  <option value="FIXED">مبلغ ثابت (تومان)</option>
                </select>
              </div>
              <div>
                <label className="field-label">مقدار</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="field tabular-nums"
                  data-testid="coupon-value-input"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">سقف تعداد کل</label>
                <input
                  type="number"
                  min={1}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  className="field tabular-nums"
                />
              </div>
              <div>
                <label className="field-label">حداقل خرید (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={minAmountToman}
                  onChange={(e) => setMinAmountToman(e.target.value)}
                  className="field tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="field-label">تاریخ انقضا (اختیاری — تقویم شمسی)</label>
              <JalaliDatePicker value={validUntilDate} onChange={setValidUntilDate} />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={saving}
              data-testid="create-coupon-btn"
            >
              {saving ? 'در حال ثبت...' : 'ذخیره کد تخفیف'}
            </Button>
          </form>

          <div className="table-shell overflow-x-auto h-fit">
            <table className="w-full">
              <thead className="table-head">
                <tr>
                  <th className="px-5 py-3 text-right font-medium">کد</th>
                  <th className="px-5 py-3 text-right font-medium">مقدار</th>
                  <th className="px-5 py-3 text-right font-medium">مصرف</th>
                  <th className="px-5 py-3 text-right font-medium">وضعیت</th>
                  <th className="px-5 py-3 text-center font-medium">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {coupons.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">
                      <Ticket className="mx-auto mb-2 h-7 w-7 text-slate-400" aria-hidden />
                      هنوز کد تخفیفی ساخته نشده است.
                    </td>
                  </tr>
                ) : (
                  coupons.map((c) => (
                    <tr key={c.id} className="table-row">
                      <td className="px-5 py-4 font-mono text-sm font-bold text-slate-900" dir="ltr">
                        {c.code}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-700 tabular-nums">
                        {c.discountType === 'PERCENT'
                          ? `${toPersianDigits(String(c.discountValue))}٪`
                          : `${formatNum(c.discountValue)} تومان`}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 tabular-nums">
                        {formatNum(c.usedCount)} از{' '}
                        {c.maxUses !== null ? formatNum(c.maxUses) : 'نامحدود'}
                      </td>
                      <td className="px-5 py-4 text-xs font-semibold">
                        <span className={c.isActive ? 'text-emerald-700' : 'text-slate-400'}>
                          {c.isActive ? 'فعال' : 'غیرفعال'}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-center">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => toggleActive(c)}
                          className="whitespace-nowrap"
                        >
                          <Power className="ml-1 h-3.5 w-3.5" aria-hidden />
                          {c.isActive ? 'توقف' : 'فعالسازی'}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
