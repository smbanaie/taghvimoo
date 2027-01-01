// src/app/dashboard/event-types/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import { ClipboardList, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { fetchCurrentSession } from '@/lib/auth/session-client'
import type { SessionUser } from '@/lib/auth/session'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { INTAKE_TEMPLATES } from '@/lib/tenants/presets'
import type {
  BranchRecord,
  BusinessMemberRecord,
  BusinessRecord,
  IntakeFieldRecord,
  IntakeFieldTypeValue,
} from '@/lib/tenants/types'

type EventType = {
  id: string
  businessId?: string | null
  branchId?: string | null
  serviceKind?: 'APPOINTMENT' | 'GROUP_CLASS' | 'GYM_PASS'
  title: string
  titleFa?: string
  description?: string
  duration: number
  bookingMinLead: number
  priceToman?: number
  capacity?: number
  bufferAfterMin?: number
  requiresApproval?: boolean
  meetingUrl?: string | null
  depositPercent?: number
  isActive: boolean
  staffMemberIds?: string[]
  intakeFields?: IntakeFieldRecord[]
}

type DraftIntakeField = {
  key: string
  labelFa: string
  fieldType: IntakeFieldTypeValue
  optionsText: string
  isRequired: boolean
}

export default function EventTypesPage() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [eventTypes, setEventTypes] = useState<EventType[]>([])
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([])
  const [branches, setBranches] = useState<BranchRecord[]>([])
  const [staff, setStaff] = useState<BusinessMemberRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const [form, setForm] = useState({
    businessId: '',
    branchId: '',
    title: '',
    titleFa: '',
    description: '',
    duration: 30,
    bookingMinLead: 60,
    priceToman: 0,
    capacity: 1,
    bufferAfterMin: 0,
    requiresApproval: false,
    meetingUrl: '',
    depositPercent: 0,
    staffMemberIds: [] as string[],
  })
  const [showForm, setShowForm] = useState(false)

  // Intake builder drawer/panel state
  const [intakeService, setIntakeService] = useState<EventType | null>(null)
  const [intakeDraft, setIntakeDraft] = useState<DraftIntakeField[]>([])
  const [savingIntake, setSavingIntake] = useState(false)

  const loadBusinessMeta = useCallback(async (businessId: string) => {
    if (!businessId) {
      setBranches([])
      setStaff([])
      return
    }
    const [brRes, stRes] = await Promise.all([
      fetch(`/api/v1/businesses/${businessId}/branches`, { credentials: 'include' }),
      fetch(`/api/v1/businesses/${businessId}/staff`, { credentials: 'include' }),
    ])
    const brData = await brRes.json().catch(() => ({}))
    const stData = await stRes.json().catch(() => ({}))
    setBranches(Array.isArray(brData.branches) ? brData.branches : [])
    setStaff(
      Array.isArray(stData.staff)
        ? stData.staff.filter((m: BusinessMemberRecord) => m.isBookable && m.isActive)
        : [],
    )
  }, [])

  const { activeBusinessId, loadingWorkspaces } = useWorkspace()

  const loadAll = useCallback(async (preferredBizId?: string) => {
    try {
      const qs = preferredBizId ? `?businessId=${encodeURIComponent(preferredBizId)}` : ''
      const [svcRes, bizRes] = await Promise.all([
        fetch(`/api/v1/services${qs}`, { credentials: 'include' }),
        fetch('/api/v1/businesses', { credentials: 'include' }),
      ])
      const svcData = await svcRes.json()
      const bizData = await bizRes.json().catch(() => ({}))
      if (!svcRes.ok) throw new Error(svcData.error || 'خطا در دریافت خدمات.')
      setEventTypes(Array.isArray(svcData.services) ? svcData.services : [])
      setBusinesses(Array.isArray(bizData.businesses) ? bizData.businesses : [])
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchCurrentSession().then((s) => {
      setSession(s)
      if (!s) {
        setLoading(false)
      }
    })
  }, [])

  useEffect(() => {
    if (session && !loadingWorkspaces) {
      void loadAll(activeBusinessId || undefined)
    }
  }, [session, loadingWorkspaces, activeBusinessId, loadAll])

  if (loading || !session) return null

  const handleAdd = () => {
    const defaultBizId = businesses[0]?.id || ''
    setForm({
      businessId: defaultBizId,
      branchId: '',
      title: '',
      titleFa: '',
      description: '',
      duration: 30,
      bookingMinLead: 60,
      priceToman: 0,
      capacity: 1,
      bufferAfterMin: 0,
      requiresApproval: false,
      meetingUrl: '',
      depositPercent: 0,
      staffMemberIds: [],
    })
    if (defaultBizId) loadBusinessMeta(defaultBizId)
    setEditingId(null)
    setShowForm(true)
    setError(null)
    setMessage(null)
  }

  const handleEdit = (et: EventType) => {
    const bizId = et.businessId || ''
    setForm({
      businessId: bizId,
      branchId: et.branchId || '',
      title: et.title,
      titleFa: et.titleFa || '',
      description: et.description || '',
      duration: et.duration,
      bookingMinLead: et.bookingMinLead,
      priceToman: et.priceToman ?? 0,
      capacity: et.capacity ?? 1,
      bufferAfterMin: et.bufferAfterMin ?? 0,
      requiresApproval: Boolean(et.requiresApproval),
      meetingUrl: et.meetingUrl ?? '',
      depositPercent: et.depositPercent ?? 0,
      staffMemberIds: et.staffMemberIds ?? [],
    })
    if (bizId) loadBusinessMeta(bizId)
    setEditingId(et.id)
    setShowForm(true)
    setError(null)
    setMessage(null)
  }

  const handleDelete = async (id: string) => {
    setError(null)
    try {
      const res = await fetch(`/api/v1/services/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error || 'خطا در حذف رویداد.')
        return
      }
      setEventTypes((current) => current.filter((et) => et.id !== id))
      setConfirmDeleteId(null)
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    }
  }

  const handleSave = async () => {
    if (!form.title.trim()) {
      setError('عنوان رویداد الزامی است.')
      return
    }
    setSaving(true)
    setError(null)

    try {
      const url = editingId ? `/api/v1/services/${editingId}` : '/api/v1/services'
      const method = editingId ? 'PATCH' : 'POST'
      const payload = {
        ...form,
        businessId: form.businessId || null,
        branchId: form.branchId || null,
        serviceKind: form.capacity > 1 ? 'GROUP_CLASS' : 'APPOINTMENT',
      }
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره رویداد.')
        return
      }

      if (editingId) {
        setEventTypes((current) =>
          current.map((et) => (et.id === editingId ? data.service : et)),
        )
      } else {
        setEventTypes((current) => [...current, data.service])
      }
      setShowForm(false)
      setMessage('خدمت با موفقیت ذخیره شد.')
    } catch {
      setError('خطا در برقراری اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const openIntakeBuilder = (et: EventType) => {
    setIntakeService(et)
    const fields = (et.intakeFields ?? []).map((f) => ({
      key: f.key,
      labelFa: f.labelFa,
      fieldType: f.fieldType,
      optionsText: (f.options ?? []).join('، '),
      isRequired: f.isRequired,
    }))
    setIntakeDraft(fields)
    setError(null)
    setMessage(null)
  }

  const applyIntakeTemplate = (templateKey: 'data_infra' | 'medical_dental') => {
    const tpl = INTAKE_TEMPLATES[templateKey]
    if (!tpl) return
    setIntakeDraft(
      tpl.fields.map((f) => ({
        key: f.key,
        labelFa: f.labelFa,
        fieldType: f.fieldType,
        optionsText: (f.options ?? []).join('، '),
        isRequired: f.isRequired,
      })),
    )
  }

  const addIntakeFieldRow = () => {
    setIntakeDraft((prev) => [
      ...prev,
      {
        key: `field_${prev.length + 1}`,
        labelFa: '',
        fieldType: 'TEXT',
        optionsText: '',
        isRequired: false,
      },
    ])
  }

  const saveIntakeFields = async () => {
    if (!intakeService) return
    setSavingIntake(true)
    setError(null)
    try {
      const payloadFields = intakeDraft
        .filter((f) => f.labelFa.trim())
        .map((f, idx) => ({
          key: f.key.replace(/[^a-zA-Z0-9_]/g, '_') || `q_${idx + 1}`,
          labelFa: f.labelFa.trim(),
          fieldType: f.fieldType,
          options: f.optionsText
            .split(/[،,]/)
            .map((s) => s.trim())
            .filter(Boolean),
          isRequired: f.isRequired,
        }))

      const res = await fetch(`/api/v1/services/${intakeService.id}/intake-fields`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ fields: payloadFields }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره فرم اطلاعات تکمیلی.')
        return
      }
      setEventTypes((prev) =>
        prev.map((et) =>
          et.id === intakeService.id ? { ...et, intakeFields: data.fields } : et,
        ),
      )
      setIntakeService(null)
      setMessage('فرم اطلاعات پیش از رزرو ذخیره شد.')
    } finally {
      setSavingIntake(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">خدمات و فرم‌های پذیرش</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">انواع رویداد</h1>
          <p className="mt-1 text-sm text-slate-500">
            انواع خدمات، تعرفه، نیاز به تایید مدیر، متخصصان مجاز و فرم پرسش‌های پیش از رزرو را
            تعریف کنید.
          </p>
        </div>
        <Button onClick={handleAdd}>افزودن نوع رویداد</Button>
      </div>

      {error && (
        <div
          data-testid="event-types-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {showForm && (
        <div className="surface p-5 sm:p-6">
          <h2 className="text-base font-semibold text-slate-900">
            {editingId ? 'ویرایش رویداد' : 'افزودن نوع رویداد جدید'}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleSave()
            }}
            className="mt-5 space-y-4"
          >
            {businesses.length > 0 && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="field-label">کسب‌وکار مرتبط</label>
                  <select
                    value={form.businessId}
                    onChange={(e) => {
                      const bizId = e.target.value
                      setForm({ ...form, businessId: bizId, branchId: '', staffMemberIds: [] })
                      loadBusinessMeta(bizId)
                    }}
                    className="field"
                  >
                    <option value="">حساب شخصی (بدون کسب‌وکار)</option>
                    {businesses.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                {branches.length > 0 && (
                  <div>
                    <label className="field-label">شعبه (اختیاری)</label>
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
                )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label">عنوان</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="field"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="field-label">عنوان فارسی</label>
                <input
                  value={form.titleFa}
                  onChange={(e) => setForm({ ...form, titleFa: e.target.value })}
                  placeholder="مثال: مشاوره"
                  className="field"
                  disabled={saving}
                />
              </div>
            </div>
            <div>
              <label className="field-label">توضیحات</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
                className="field h-auto py-2.5"
                disabled={saving}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label">مدت (دقیقه)</label>
                <input
                  type="number"
                  value={form.duration}
                  onChange={(e) => setForm({ ...form, duration: parseInt(e.target.value) || 30 })}
                  className="field"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="field-label">حداقل زمان قبل از رزرو (دقیقه)</label>
                <input
                  type="number"
                  value={form.bookingMinLead}
                  onChange={(e) =>
                    setForm({ ...form, bookingMinLead: parseInt(e.target.value) || 60 })
                  }
                  className="field"
                  disabled={saving}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="field-label">مبلغ تعرفه (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={form.priceToman}
                  onChange={(e) =>
                    setForm({ ...form, priceToman: Math.max(0, parseInt(e.target.value) || 0) })
                  }
                  className="field"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="field-label">ظرفیت هم‌زمان (برای باشگاه &gt; ۱)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={form.capacity}
                  onChange={(e) =>
                    setForm({ ...form, capacity: Math.max(1, parseInt(e.target.value) || 1) })
                  }
                  className="field"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="field-label">زمان استراحت پس از نوبت (دقیقه)</label>
                <input
                  type="number"
                  min={0}
                  value={form.bufferAfterMin}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bufferAfterMin: Math.max(0, parseInt(e.target.value) || 0),
                    })
                  }
                  className="field"
                  disabled={saving}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="field-label">لینک جلسه آنلاین (اختیاری)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={form.meetingUrl}
                  onChange={(e) => setForm({ ...form, meetingUrl: e.target.value })}
                  placeholder="https://meet.jit.si/..."
                  className="field"
                  disabled={saving}
                />
              </div>
              <div>
                <label className="field-label">درصد بیعانه (۰ تا ۹۹)</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={form.depositPercent}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      depositPercent: Math.max(0, Math.min(99, parseInt(e.target.value) || 0)),
                    })
                  }
                  className="field"
                  disabled={saving}
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.requiresApproval}
                onChange={(e) => setForm({ ...form, requiresApproval: e.target.checked })}
              />
              نیاز به تایید مدیر کسب‌وکار پیش از قطعی شدن رزرو
            </label>

            {staff.length > 0 && (
              <div>
                <p className="field-label">متخصصان ارائه‌دهندهٔ این خدمت</p>
                <div className="flex flex-wrap gap-2">
                  {staff.map((m) => {
                    const checked = form.staffMemberIds.includes(m.id)
                    return (
                      <label
                        key={m.id}
                        className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                          checked
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...form.staffMemberIds, m.id]
                              : form.staffMemberIds.filter((id) => id !== m.id)
                            setForm({ ...form, staffMemberIds: next })
                          }}
                        />
                        {m.displayName}
                      </label>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowForm(false)}
                disabled={saving}
              >
                انصراف
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'در حال ذخیره...' : 'ذخیره'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Custom Intake Form Builder Drawer */}
      {intakeService && (
        <div className="surface space-y-4 p-5 sm:p-6" data-testid="intake-builder-panel">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                فرم اطلاعات پیش از رزرو — {intakeService.titleFa || intakeService.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                پرسش‌هایی مثل استک فناوری فعلی، مشکل اصلی یا شرح حال را تعریف کنید.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => applyIntakeTemplate('data_infra')}
              >
                اعمال قالب مشاوره زیرساخت داده
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => applyIntakeTemplate('medical_dental')}
              >
                قالب پذیرش کلینیک
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {intakeDraft.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                هیچ پرسشی تعریف نشده است. می‌توانید یکی از قالب‌های بالا را اعمال کنید یا پرسش جدید
                بیفزایید.
              </p>
            ) : (
              intakeDraft.map((field, idx) => (
                <div
                  key={`${field.key}-${idx}`}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 sm:grid-cols-[1.5fr_0.8fr_1fr_auto]"
                >
                  <input
                    type="text"
                    value={field.labelFa}
                    onChange={(e) => {
                      const next = [...intakeDraft]
                      next[idx] = { ...field, labelFa: e.target.value }
                      setIntakeDraft(next)
                    }}
                    placeholder="متن پرسش (مثلاً: استک فعلی فناوری شما چیست؟)"
                    className="field h-10 bg-white text-xs"
                  />
                  <select
                    value={field.fieldType}
                    onChange={(e) => {
                      const next = [...intakeDraft]
                      next[idx] = {
                        ...field,
                        fieldType: e.target.value as IntakeFieldTypeValue,
                      }
                      setIntakeDraft(next)
                    }}
                    className="field h-10 bg-white text-xs"
                  >
                    <option value="TEXT">متن کوتاه</option>
                    <option value="TEXTAREA">توضیح چندخطی</option>
                    <option value="SELECT">لیست انتخابی</option>
                    <option value="NUMBER">عدد</option>
                    <option value="CHECKBOX">تیک تأیید</option>
                  </select>
                  <input
                    type="text"
                    value={field.optionsText}
                    disabled={field.fieldType !== 'SELECT'}
                    onChange={(e) => {
                      const next = [...intakeDraft]
                      next[idx] = { ...field, optionsText: e.target.value }
                      setIntakeDraft(next)
                    }}
                    placeholder="گزینه‌ها با کاما (فقط انتخابی)"
                    className="field h-10 bg-white text-xs"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={field.isRequired}
                        onChange={(e) => {
                          const next = [...intakeDraft]
                          next[idx] = { ...field, isRequired: e.target.checked }
                          setIntakeDraft(next)
                        }}
                      />
                      اجباری
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setIntakeDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="حذف پرسش"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <Button type="button" size="sm" variant="outline" onClick={addIntakeFieldRow}>
              <Plus className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              افزودن پرسش جدید
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIntakeService(null)}
              >
                بستن
              </Button>
              <Button
                type="button"
                onClick={saveIntakeFields}
                disabled={savingIntake}
                data-testid="save-intake-btn"
              >
                {savingIntake ? 'در حال ذخیره...' : 'ذخیره فرم پرسش‌ها'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <div className="table-shell overflow-x-auto">
        <table className="w-full">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-3 text-right font-medium">عنوان</th>
              <th className="px-5 py-3 text-right font-medium">مدت</th>
              <th className="px-5 py-3 text-right font-medium">حداقل پیش‌بینی</th>
              <th className="px-5 py-3 text-right font-medium">تایید و فرم</th>
              <th className="px-5 py-3 text-right font-medium">وضعیت</th>
              <th className="px-5 py-3 text-center font-medium">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {eventTypes.map((et) => (
              <tr key={et.id} className="table-row">
                <td className="px-5 py-4">
                  <p className="font-medium text-slate-900">{et.titleFa || et.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {et.priceToman && et.priceToman > 0
                      ? `${toPersianDigits(new Intl.NumberFormat('en-US').format(et.priceToman))} تومان`
                      : 'رایگان'}
                    {(et.depositPercent ?? 0) > 0
                      ? ` · بیعانه ${toPersianDigits(String(et.depositPercent))}٪`
                      : ''}
                    {(et.capacity ?? 1) > 1 ? ` · ظرفیت ${toPersianDigits(String(et.capacity))} نفر` : ''}
                    {et.meetingUrl ? ' · جلسه آنلاین' : ''}
                  </p>
                </td>
                <td className="px-5 py-4 text-slate-600">{et.duration} دقیقه</td>
                <td className="px-5 py-4 text-slate-600">{et.bookingMinLead} دقیقه</td>
                <td className="px-5 py-4 text-xs text-slate-600">
                  <button
                    type="button"
                    onClick={() => openIntakeBuilder(et)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-primary" aria-hidden />
                    فرم ({toPersianDigits(String((et.intakeFields ?? []).length))} سوال)
                  </button>
                  {et.requiresApproval && (
                    <span className="mt-1 block text-[11px] font-semibold text-amber-700">
                      نیاز به تایید مدیر
                    </span>
                  )}
                </td>
                <td className="px-5 py-4">
                  <span
                    className={`status-pill ${
                      et.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {et.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                </td>
                <td className="px-5 py-4 text-center">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleEdit(et)}
                    className="ml-2"
                  >
                    ویرایش
                  </Button>
                  {confirmDeleteId === et.id ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => handleDelete(et.id)}
                        className="ml-2"
                      >
                        تأیید حذف
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        انصراف
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setConfirmDeleteId(et.id)}
                    >
                      حذف
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
