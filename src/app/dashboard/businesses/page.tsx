// src/app/dashboard/businesses/page.tsx
'use client'

import { useCallback, useEffect, useState } from 'react'
import Image from 'next/image'
import { Building2, Check, Copy, ExternalLink, Globe, Lock, Trash2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import {
  BUSINESS_CATEGORIES,
  PRESET_HEADER_THEMES,
  normalizeSlug,
  resolveHeaderVisual,
} from '@/lib/tenants/presets'
import type { BusinessRecord } from '@/lib/tenants/types'

type BusinessWithRole = BusinessRecord & { myRole: string; hasAccessPasscode?: boolean }

export default function BusinessesPage() {
  const { activeBusinessId, setActiveBusinessId, refreshWorkspaces } = useWorkspace()
  const [businesses, setBusinesses] = useState<BusinessWithRole[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [form, setForm] = useState({
    name: '',
    slug: '',
    categoryId: 'salon',
    description: '',
    isPublic: true,
    headerType: 'PRESET' as 'PRESET' | 'CUSTOM',
    headerImageUrl: null as string | null,
    presetThemeId: 'salon-warm',
    requiresApprovalDefault: false,
    accessPasscode: '',
  })

  const selectBiz = useCallback((biz: BusinessWithRole) => {
    setSelectedId(biz.id)
    setForm({
      name: biz.name,
      slug: biz.slug,
      categoryId: biz.categoryId,
      description: biz.description || '',
      isPublic: biz.isPublic,
      headerType: biz.headerType,
      headerImageUrl: biz.headerImageUrl,
      presetThemeId: biz.presetThemeId,
      requiresApprovalDefault: biz.requiresApprovalDefault,
      accessPasscode: '',
    })
  }, [])

  const loadBusinesses = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/v1/businesses', { credentials: 'include' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'خطا در دریافت کسب‌وکارها')
      const list: BusinessWithRole[] = Array.isArray(data.businesses) ? data.businesses : []
      setBusinesses(list)
      if (list.length > 0) {
        const preferred =
          (activeBusinessId && list.find((b) => b.id === activeBusinessId)) || list[0]
        selectBiz(preferred)
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [activeBusinessId, selectBiz])

  useEffect(() => {
    loadBusinesses()
  }, [loadBusinesses])

  useEffect(() => {
    if (!activeBusinessId || businesses.length === 0 || activeBusinessId === selectedId) return
    const target = businesses.find((b) => b.id === activeBusinessId)
    if (target) {
      selectBiz(target)
      setMessage(null)
      setError(null)
    }
  }, [activeBusinessId, businesses, selectedId, selectBiz])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      if (selectedId) {
        fd.append('businessId', selectedId)
      }
      const res = await fetch('/api/v1/uploads/header', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در آپلود تصویر.')
        return
      }
      setForm((prev) => ({
        ...prev,
        headerType: 'CUSTOM',
        headerImageUrl: data.url,
      }))
    } catch {
      setError('خطا در ارسال فایل.')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleRemoveHeader = async () => {
    if (!selectedId) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          headerType: 'PRESET',
          headerImageUrl: null,
          presetThemeId: form.presetThemeId,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در حذف تصویر هدر.')
        return
      }
      setForm((prev) => ({
        ...prev,
        headerType: 'PRESET',
        headerImageUrl: null,
      }))
      setBusinesses((prev) =>
        prev.map((b) => (b.id === selectedId ? { ...b, ...data.business } : b)),
      )
      setMessage('تصویر هدر اختصاصی حذف شد.')
    } catch {
      setError('خطا در ارتباط با سرور.')
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedId) return
    setSaving(true)
    setError(null)
    setMessage(null)

    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        slug: normalizeSlug(form.slug),
        categoryId: form.categoryId,
        description: form.description,
        isPublic: form.isPublic,
        headerType: form.headerType,
        headerImageUrl: form.headerImageUrl,
        presetThemeId: form.presetThemeId,
        requiresApprovalDefault: form.requiresApprovalDefault,
      }
      if (form.accessPasscode.trim()) {
        payload.accessPasscode = form.accessPasscode.trim()
      }
      const res = await fetch(`/api/v1/businesses/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره تغییرات.')
        return
      }

      setBusinesses((prev) =>
        prev.map((b) => (b.id === selectedId ? { ...b, ...data.business } : b)),
      )
      setForm((prev) => ({ ...prev, accessPasscode: '' }))
      void refreshWorkspaces()
      setMessage('تنظیمات کسب‌وکار با موفقیت ذخیره شد.')
    } catch {
      setError('خطا در ارتباط با سرور.')
    } finally {
      setSaving(false)
    }
  }

  const handleClearPasscode = async () => {
    if (!selectedId) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${selectedId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ accessPasscode: null }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در حذف رمز دسترسی.')
        return
      }
      setBusinesses((prev) =>
        prev.map((b) =>
          b.id === selectedId ? { ...b, ...data.business, hasAccessPasscode: false } : b,
        ),
      )
      setForm((prev) => ({ ...prev, accessPasscode: '' }))
      void refreshWorkspaces()
      setMessage('رمز دسترسی صفحهٔ خصوصی حذف شد.')
    } catch {
      setError('خطا در ارتباط با سرور.')
    } finally {
      setSaving(false)
    }
  }

  const copyLink = async (slug: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${slug}`)
      setCopiedSlug(slug)
      setTimeout(() => setCopiedSlug(null), 2000)
    } catch {
      // ignore clipboard error in restricted context
    }
  }

  if (loading) return null

  const selectedBiz = businesses.find((b) => b.id === selectedId) ?? null
  const activeVisual = resolveHeaderVisual(form)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">چندکسب‌وکاری</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">کسب‌وکارهای من</h1>
          <p className="mt-1 text-sm text-slate-500">
            مدیریت نشانی اختصاصی، انتشار در جستجو، هدر صفحه و تنظیمات پذیرش هر مجموعه.
          </p>
        </div>
        <a
          href="/onboarding"
          className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-white hover:bg-primary/90"
        >
          + ساخت کسب‌وکار جدید
        </a>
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
        <div className="surface p-10 text-center">
          <Building2 className="mx-auto h-10 w-10 text-slate-400" aria-hidden />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            هنوز کسب‌وکاری ثبت نکرده‌اید
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            برای ساخت لینک اختصاصی، افزودن شعبه‌ها و پرسنل، اولین کسب‌وکار خود را ایجاد کنید.
          </p>
          <a
            href="/onboarding"
            className="mt-5 inline-flex h-11 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-white hover:bg-primary/90"
          >
            شروع راه‌اندازی
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Business Selector List */}
          <div className="space-y-2">
            {businesses.map((biz) => {
              const active = biz.id === selectedId
              return (
                <button
                  key={biz.id}
                  type="button"
                  onClick={() => {
                    selectBiz(biz)
                    setActiveBusinessId(biz.id)
                    setMessage(null)
                    setError(null)
                  }}
                  className={`w-full rounded-2xl border p-4 text-right transition ${
                    active
                      ? 'border-primary bg-white shadow-sm ring-1 ring-primary/20'
                      : 'border-slate-200 bg-white/70 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-900">
                      {biz.name}
                    </span>
                    {biz.isPublic ? (
                      <Globe className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                    ) : (
                      <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500" dir="ltr">
                    /{biz.slug}
                  </p>
                </button>
              )
            })}
          </div>

          {/* Business Settings Editor */}
          <form onSubmit={handleSave} className="surface space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">{form.name}</h2>
                <p className="text-xs text-slate-500" dir="ltr">
                  /{form.slug}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyLink(form.slug)}
                >
                  {copiedSlug === form.slug ? (
                    <>
                      <Check className="ml-1.5 h-3.5 w-3.5 text-emerald-600" aria-hidden />
                      کپی شد
                    </>
                  ) : (
                    <>
                      <Copy className="ml-1.5 h-3.5 w-3.5" aria-hidden />
                      کپی لینک
                    </>
                  )}
                </Button>
                <a
                  href={`/${form.slug}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  صفحهٔ رزرو
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </div>
            </div>

            {/* Live Header Preview */}
            <div className={`relative h-40 w-full overflow-hidden rounded-2xl bg-gradient-to-br ${activeVisual.theme.gradientClass}`}>
              {activeVisual.imageUrl && (
                <Image
                  src={activeVisual.imageUrl}
                  alt={form.name}
                  fill
                  sizes="600px"
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
              <div className="absolute bottom-3 right-4 text-white">
                <p className="text-sm font-bold">{form.name}</p>
                <p className="text-xs text-white/80">پیش‌نمایش هدر صفحهٔ رزرو</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label">نام کسب‌وکار</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="field"
                  required
                />
              </div>
              <div>
                <label className="field-label">آدرس اختصاصی (Slug)</label>
                <input
                  type="text"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: normalizeSlug(e.target.value) })}
                  className="field font-mono text-left"
                  dir="ltr"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label">دسته‌بندی</label>
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                  className="field"
                >
                  {BUSINESS_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameFa}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.isPublic}
                    onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                  />
                  نمایش عمومی در جستجوی صفحهٔ اصلی
                </label>
                {!form.isPublic && (
                  <div className="space-y-2">
                    <input
                      type="password"
                      dir="ltr"
                      value={form.accessPasscode}
                      onChange={(e) => setForm({ ...form, accessPasscode: e.target.value })}
                      placeholder="رمز دسترسی صفحهٔ خصوصی (اختیاری — برای تغییر وارد کنید)"
                      className="field text-xs"
                      data-testid="private-passcode-input"
                    />
                    {selectedBiz?.hasAccessPasscode && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                        <span>رمز دسترسی برای این صفحه فعال است.</span>
                        <button
                          type="button"
                          onClick={handleClearPasscode}
                          disabled={saving}
                          className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline disabled:opacity-50"
                          data-testid="clear-passcode-btn"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden />
                          حذف رمز دسترسی
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="field-label">معرفی کسب‌وکار</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={2}
                className="field h-auto py-2.5"
              />
            </div>

            {/* Header customization */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">تصویر هدر صفحه</p>
                <div className="flex items-center gap-2">
                  {(form.headerType === 'CUSTOM' || Boolean(form.headerImageUrl)) && (
                    <button
                      type="button"
                      onClick={handleRemoveHeader}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      data-testid="remove-header-btn"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      حذف تصویر هدر
                    </button>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" aria-hidden />
                    {uploading ? 'در حال آپلود...' : 'آپلود تصویر دلخواه'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUpload}
                      className="hidden"
                      data-testid="upload-header-input"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {PRESET_HEADER_THEMES.map((preset) => {
                  const selected =
                    form.headerType === 'PRESET' && form.presetThemeId === preset.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          headerType: 'PRESET',
                          presetThemeId: preset.id,
                        })
                      }
                      className={`rounded-xl border p-1.5 text-right transition ${
                        selected ? 'border-primary ring-2 ring-primary/20' : 'border-slate-200'
                      }`}
                    >
                      <div className={`relative h-14 w-full overflow-hidden rounded-lg bg-gradient-to-br ${preset.gradientClass}`}>
                        {preset.imageUrl && (
                          <Image
                            src={preset.imageUrl}
                            alt={preset.nameFa}
                            fill
                            sizes="200px"
                            referrerPolicy="no-referrer"
                            className="object-cover"
                          />
                        )}
                      </div>
                      <p className="mt-1.5 truncate text-[11px] font-medium text-slate-700">
                        {preset.nameFa}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-100 pt-4">
              <Button type="submit" disabled={saving}>
                {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات کسب‌وکار'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
