// src/app/dashboard/staff/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Clock, Plus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BranchRecord, BusinessMemberRecord, BusinessRecord } from '@/lib/tenants/types'
import { fa } from '@/lib/translations/fa'

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه']

type StaffWithAvailability = BusinessMemberRecord & {
  availability?: Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>
}

export default function StaffPage() {
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([])
  const [selectedBizId, setSelectedBizId] = useState('')
  const [branches, setBranches] = useState<BranchRecord[]>([])
  const [staff, setStaff] = useState<StaffWithAvailability[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const [form, setForm] = useState({
    displayName: '',
    specialtyTitle: '',
    phoneNumber: '',
    branchId: '',
    role: 'STAFF' as 'ADMIN' | 'BRANCH_MANAGER' | 'STAFF',
    isBookable: true,
  })

  const [editingHoursMember, setEditingHoursMember] = useState<StaffWithAvailability | null>(null)
  const [hoursDraft, setHoursDraft] = useState<
    Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>
  >([])

  const loadBizData = useCallback(async (businessId: string) => {
    const [bRes, sRes] = await Promise.all([
      fetch(`/api/v1/businesses/${businessId}/branches`, { credentials: 'include' }),
      fetch(`/api/v1/businesses/${businessId}/staff`, { credentials: 'include' }),
    ])
    const bData = await bRes.json()
    const sData = await sRes.json()
    setBranches(Array.isArray(bData.branches) ? bData.branches : [])
    setStaff(Array.isArray(sData.staff) ? sData.staff : [])
  }, [])

  useEffect(() => {
    fetch('/api/v1/businesses', { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        const list = Array.isArray(data.businesses) ? data.businesses : []
        setBusinesses(list)
        if (list.length > 0) {
          setSelectedBizId(list[0].id)
          loadBizData(list[0].id)
        }
      })
      .finally(() => setLoading(false))
  }, [loadBizData])

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedBizId || !form.displayName.trim()) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${selectedBizId}/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...form,
          branchId: form.branchId || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در افزودن متخصص.')
        return
      }
      await loadBizData(selectedBizId)
      setForm({
        displayName: '',
        specialtyTitle: '',
        phoneNumber: '',
        branchId: '',
        role: 'STAFF',
        isBookable: true,
      })
      setMessage('متخصص جدید اضافه شد و ساعات کاری پیش‌فرض ثبت گردید.')
    } finally {
      setSaving(false)
    }
  }

  const openHoursEditor = (member: StaffWithAvailability) => {
    const existing = member.availability ?? []
    const fullWeek = WEEKDAYS.map((_, wd) => {
      const found = existing.find((r) => r.weekday === wd)
      return found
        ? { ...found }
        : { weekday: wd, startTime: '09:00', endTime: '17:00', isActive: wd < 6 }
    })
    setEditingHoursMember(member)
    setHoursDraft(fullWeek)
  }

  const saveMemberHours = async () => {
    if (!editingHoursMember || !selectedBizId) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/v1/businesses/${selectedBizId}/staff/${editingHoursMember.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ rules: hoursDraft }),
        },
      )
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره برنامه زمانی.')
        return
      }
      await loadBizData(selectedBizId)
      setEditingHoursMember(null)
      setMessage('ساعات کاری متخصص بروزرسانی شد.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">تیم تخصصی</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.staff.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{fa.staff.subtitle}</p>
        </div>

        {businesses.length > 0 && (
          <select
            value={selectedBizId}
            onChange={(e) => {
              setSelectedBizId(e.target.value)
              loadBizData(e.target.value)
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
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {businesses.length === 0 ? (
        <div className="surface p-8 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-400" aria-hidden />
          <p className="mt-3 text-sm text-slate-600">ابتدا یک کسب‌وکار ایجاد کنید.</p>
          <a
            href="/onboarding"
            className="mt-4 inline-flex h-10 items-center rounded-xl bg-primary px-5 text-xs font-semibold text-white"
          >
            راه‌اندازی کسب‌وکار
          </a>
        </div>
      ) : (
        <>
          <form onSubmit={handleAddStaff} className="surface space-y-4 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              افزودن آرایشگر، پزشک یا مشاور جدید
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="field-label">نام و نام خانوادگی</label>
                <input
                  value={form.displayName}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                  placeholder="مثلاً: کیان مرادی"
                  className="field"
                  required
                />
              </div>
              <div>
                <label className="field-label">عنوان تخصصی</label>
                <input
                  value={form.specialtyTitle}
                  onChange={(e) => setForm({ ...form, specialtyTitle: e.target.value })}
                  placeholder="مثلاً: متخصص فید / ایمپلنت"
                  className="field"
                />
              </div>
              <div>
                <label className="field-label">شماره همراه</label>
                <input
                  value={form.phoneNumber}
                  onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  placeholder="۰۹۱۲۰۰۰۰۰۰۰"
                  className="field text-right"
                />
              </div>
              <div>
                <label className="field-label">شعبهٔ فعالیت</label>
                <select
                  value={form.branchId}
                  onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                  className="field"
                >
                  <option value="">همه شعب</option>
                  {branches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isBookable}
                  onChange={(e) => setForm({ ...form, isBookable: e.target.checked })}
                />
                امکان رزرو مستقیم نوبت توسط مشتریان
              </label>
              <Button type="submit" disabled={saving}>
                {saving ? 'در حال ثبت...' : 'افزودن به تیم'}
              </Button>
            </div>
          </form>

          {editingHoursMember && (
            <div className="surface space-y-4 p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  ساعات کاری هفتگی — {editingHoursMember.displayName}
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setEditingHoursMember(null)}
                >
                  بستن
                </Button>
              </div>
              <div className="space-y-2.5">
                {hoursDraft.map((row, idx) => (
                  <div
                    key={row.weekday}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs"
                  >
                    <label className="flex w-28 items-center gap-2 font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={row.isActive}
                        onChange={(e) => {
                          const next = [...hoursDraft]
                          next[idx] = { ...row, isActive: e.target.checked }
                          setHoursDraft(next)
                        }}
                      />
                      {WEEKDAYS[row.weekday]}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={row.startTime}
                        disabled={!row.isActive}
                        onChange={(e) => {
                          const next = [...hoursDraft]
                          next[idx] = { ...row, startTime: e.target.value }
                          setHoursDraft(next)
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      />
                      <span>تا</span>
                      <input
                        type="time"
                        value={row.endTime}
                        disabled={!row.isActive}
                        onChange={(e) => {
                          const next = [...hoursDraft]
                          next[idx] = { ...row, endTime: e.target.value }
                          setHoursDraft(next)
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingHoursMember(null)}
                >
                  انصراف
                </Button>
                <Button type="button" onClick={saveMemberHours} disabled={saving}>
                  ذخیره ساعات کاری
                </Button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {staff.map((m) => {
              const branchName = branches.find((b) => b.id === m.branchId)?.name || 'همه شعب'
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">{m.displayName}</h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {m.specialtyTitle || 'متخصص'} · {branchName}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-emerald-700">
                        {m.isBookable ? 'قابل رزرو' : 'فقط مدیریتی'}
                      </span>
                    </div>
                    {m.phoneNumber && (
                      <p className="mt-2 text-xs text-slate-500" dir="ltr">
                        {m.phoneNumber}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs text-slate-500">
                      {(m.availability ?? []).filter((a) => a.isActive).length} روز کاری فعال
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openHoursEditor(m)}
                    >
                      <Clock className="ml-1.5 h-3.5 w-3.5" aria-hidden />
                      تنظیم ساعات کاری
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
