// src/app/dashboard/branches/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { IRAN_CITIES } from '@/lib/tenants/presets'
import type { BranchRecord, BusinessRecord } from '@/lib/tenants/types'

export default function BranchesPage() {
  const { activeBusinessId } = useWorkspace()
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([])
  const [selectedBizId, setSelectedBizId] = useState('')
  const [branches, setBranches] = useState<BranchRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '',
    city: 'تهران',
    neighborhood: '',
    address: '',
    phone: '',
  })

  const loadBranches = useCallback(async (businessId: string) => {
    const res = await fetch(`/api/v1/businesses/${businessId}/branches`, {
      credentials: 'include',
    })
    const data = await res.json()
    if (res.ok) {
      setBranches(Array.isArray(data.branches) ? data.branches : [])
    }
  }, [])

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          const preferred =
            activeBusinessId && list.some((b: BusinessRecord) => b.id === activeBusinessId)
              ? activeBusinessId
              : list[0].id
          setSelectedBizId(preferred)
          loadBranches(preferred)
        }
      })
      .finally(() => setLoading(false))
  }, [activeBusinessId, loadBranches])

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBizId || !form.name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/v1/businesses/${selectedBizId}/branches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در افزودن شعبه.')
        return
      }
      setBranches((prev) => [...prev, data.branch])
      setForm({ name: '', city: 'تهران', neighborhood: '', address: '', phone: '' })
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (branch: BranchRecord) => {
    const res = await fetch(`/api/v1/businesses/${selectedBizId}/branches/${branch.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ isActive: !branch.isActive }),
    })
    const data = await res.json()
    if (res.ok && data.branch) {
      setBranches((prev) => prev.map((b) => (b.id === branch.id ? data.branch : b)))
    }
  }

  if (loading) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">موقعیت و شعب</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">مدیریت شعبه‌ها</h1>
          <p className="mt-1 text-sm text-slate-500">
            برای هر کسب‌وکار می‌توانید چندین شعبه با شهر و نشانی مستقل تعریف کنید.
          </p>
        </div>

        {businesses.length > 0 && (
          <select
            value={selectedBizId}
            onChange={(e) => {
              setSelectedBizId(e.target.value)
              loadBranches(e.target.value)
            }}
            className="field max-w-xs"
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

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center">
          <p className="text-sm text-slate-600">ابتدا از بخش راه‌اندازی یک کسب‌وکار ایجاد کنید.</p>
          <a
            href="/onboarding"
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
          >
            راه‌اندازی کسب‌وکار
          </a>
        </div>
      ) : (
        <>
          <form onSubmit={handleAddBranch} className="surface space-y-4 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              افزودن شعبهٔ جدید
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="field-label">نام شعبه</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="مثلاً: شعبهٔ جردن"
                  className="field"
                  required
                />
              </div>
              <div>
                <label className="field-label">شهر</label>
                <select
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="field"
                >
                  {IRAN_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="field-label">محله</label>
                <input
                  value={form.neighborhood}
                  onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                  placeholder="جردن / سعادت‌آباد"
                  className="field"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label">نشانی کامل</label>
                <input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="field"
                />
              </div>
              <div>
                <label className="field-label">تلفن تماس</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="field text-right"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? 'در حال ثبت...' : 'افزودن شعبه'}
              </Button>
            </div>
          </form>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {branches.map((branch) => (
              <div
                key={branch.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-primary" aria-hidden />
                      <h3 className="text-base font-bold text-slate-900">{branch.name}</h3>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        branch.isActive ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {branch.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium text-slate-700">
                    {branch.city}
                    {branch.neighborhood ? ` · ${branch.neighborhood}` : ''}
                  </p>
                  {branch.address && (
                    <p className="mt-1 text-xs leading-6 text-slate-500">{branch.address}</p>
                  )}
                  {branch.phone && (
                    <p className="mt-1 text-xs text-slate-500" dir="ltr">
                      {branch.phone}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => toggleActive(branch)}
                  >
                    {branch.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
