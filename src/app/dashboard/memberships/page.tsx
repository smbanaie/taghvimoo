// src/app/dashboard/memberships/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Dumbbell, Plus, Power, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fa } from '@/lib/translations/fa'

interface PlanItem {
  id: string
  businessId: string
  nameFa: string
  billingCycle: 'MONTHLY' | 'QUARTERLY' | 'SESSION_PACK'
  durationDays: number
  sessionCredits: number | null
  priceToman: number
  isActive: boolean
}

function formatToman(n: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(n))} تومان`
}

function cycleLabel(c: PlanItem['billingCycle']): string {
  if (c === 'MONTHLY') return fa.memberships.monthly
  if (c === 'QUARTERLY') return fa.memberships.quarterly
  return fa.memberships.sessionPack
}

export default function MembershipsDashboardPage() {
  const { businesses, activeBusinessId, setActiveBusinessId, loadingWorkspaces } = useWorkspace()
  const selectedBusinessId =
    activeBusinessId && businesses.some((b) => b.id === activeBusinessId)
      ? activeBusinessId
      : businesses[0]?.id || ''
  const [plans, setPlans] = useState<PlanItem[]>([])
  const loading = loadingWorkspaces
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [nameFa, setNameFa] = useState('')
  const [billingCycle, setBillingCycle] = useState<PlanItem['billingCycle']>('MONTHLY')
  const [durationDays, setDurationDays] = useState('30')
  const [sessionCredits, setSessionCredits] = useState('12')
  const [priceToman, setPriceToman] = useState('1800000')

  const loadPlans = useCallback(async (bizId: string) => {
    if (!bizId) return
    const res = await fetch(`/api/v1/memberships/plans?businessId=${encodeURIComponent(bizId)}`)
    const data = await res.json()
    if (res.ok) {
      setPlans(Array.isArray(data.plans) ? data.plans : [])
    }
  }, [])

  useEffect(() => {
    setPlans([])
    if (selectedBusinessId) {
      void loadPlans(selectedBusinessId)
    }
  }, [selectedBusinessId, loadPlans])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBusinessId) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/memberships/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId: selectedBusinessId,
          nameFa,
          billingCycle,
          durationDays: Number(durationDays) || 30,
          sessionCredits:
            billingCycle === 'SESSION_PACK' ? Number(sessionCredits) || 10 : null,
          priceToman: Number(priceToman) || 0,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت پلن.')
        return
      }
      setNameFa('')
      setNotice('پلن عضویت با موفقیت ایجاد شد.')
      await loadPlans(selectedBusinessId)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (plan: PlanItem) => {
    const res = await fetch('/api/v1/memberships/plans', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ planId: plan.id, isActive: !plan.isActive }),
    })
    if (res.ok) {
      loadPlans(selectedBusinessId)
    }
  }

  const handleDelete = async (plan: PlanItem) => {
    setError(null)
    setNotice(null)
    const res = await fetch(
      `/api/v1/memberships/plans?planId=${encodeURIComponent(plan.id)}`,
      { method: 'DELETE', credentials: 'include' },
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(data.error || 'خطا در حذف پلن.')
      return
    }
    setNotice('پلن عضویت حذف شد.')
    loadPlans(selectedBusinessId)
  }

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">باشگاه‌ها و اشتراک‌های دوره‌ای</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.memberships.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.memberships.subtitle}</p>
        </div>
        {businesses.length > 0 && (
          <select
            value={selectedBusinessId}
            onChange={(e) => {
              setActiveBusinessId(e.target.value)
            }}
            className="field max-w-xs"
            data-testid="memberships-business-select"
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
        <div className="surface p-8 text-center">
          <p className="text-sm text-slate-600">ابتدا یک کسب‌وکار یا باشگاه ثبت کنید.</p>
          <a
            href="/onboarding"
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
          >
            راه‌اندازی کسب‌وکار
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <form onSubmit={handleCreate} className="surface h-fit space-y-4 p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              تعریف پلن عضویت جدید
            </h2>
            <div>
              <label className="field-label">عنوان پلن</label>
              <input
                type="text"
                required
                value={nameFa}
                onChange={(e) => setNameFa(e.target.value)}
                placeholder="مثلاً: عضویت ماهانه نامحدود"
                className="field"
                data-testid="membership-name-input"
              />
            </div>
            <div>
              <label className="field-label">نوع دوره</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as PlanItem['billingCycle'])}
                className="field"
                data-testid="membership-cycle-select"
              >
                <option value="MONTHLY">اشتراک ماهانه</option>
                <option value="QUARTERLY">اشتراک سه‌ماهه</option>
                <option value="SESSION_PACK">بستهٔ جلسه‌ای</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">اعتبار (روز)</label>
                <input
                  type="number"
                  min={1}
                  max={730}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  className="field tabular-nums"
                />
              </div>
              {billingCycle === 'SESSION_PACK' && (
                <div>
                  <label className="field-label">تعداد جلسات</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={sessionCredits}
                    onChange={(e) => setSessionCredits(e.target.value)}
                    className="field tabular-nums"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="field-label">قیمت (تومان)</label>
              <input
                type="number"
                min={0}
                required
                value={priceToman}
                onChange={(e) => setPriceToman(e.target.value)}
                className="field tabular-nums"
                data-testid="membership-price-input"
              />
            </div>
            <Button
              type="submit"
              className="w-full"
              disabled={saving}
              data-testid="create-membership-btn"
            >
              {saving ? 'در حال ثبت...' : 'ایجاد پلن اشتراک'}
            </Button>
          </form>

          <div className="space-y-3">
            {plans.length === 0 ? (
              <div className="surface p-10 text-center text-sm text-slate-500">
                <Dumbbell className="mx-auto mb-3 h-8 w-8 text-slate-400" aria-hidden />
                هنوز پلن عضویتی برای این مجموعه ثبت نشده است.
              </div>
            ) : (
              plans.map((p) => (
                <div
                  key={p.id}
                  className="surface flex flex-wrap items-center justify-between gap-4 p-5"
                >
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{p.nameFa}</h3>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {cycleLabel(p.billingCycle)} · {toPersianDigits(String(p.durationDays))} روز
                      {p.sessionCredits
                        ? ` · ${toPersianDigits(String(p.sessionCredits))} جلسه`
                        : ' · نامحدود'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold text-primary tabular-nums">
                      {formatToman(p.priceToman)}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant={p.isActive ? 'outline' : 'ghost'}
                      onClick={() => toggleActive(p)}
                      className="whitespace-nowrap"
                    >
                      <Power className="ml-1 h-3.5 w-3.5" aria-hidden />
                      {p.isActive ? 'فعال' : 'غیرفعال'}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleDelete(p)}
                      title="حذف پلن"
                      data-testid="delete-membership-plan-btn"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" aria-hidden />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
