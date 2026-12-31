// src/components/dashboard/workspace-switcher.tsx
'use client'

import { Building2, ChevronDown, Layers } from 'lucide-react'
import { useState } from 'react'
import { useWorkspace } from './workspace-context'

export function WorkspaceSwitcher({ compact = false }: { compact?: boolean }) {
  const {
    businesses,
    activeBusiness,
    allBusinessesMode,
    setActiveBusinessId,
    setAllBusinessesMode,
    loadingWorkspaces,
  } = useWorkspace()
  const [open, setOpen] = useState(false)

  if (loadingWorkspaces) {
    return (
      <div
        className={`animate-pulse rounded-xl border border-slate-200/80 bg-slate-50 ${
          compact ? 'h-8 w-36' : 'h-14 w-full'
        }`}
      />
    )
  }

  if (businesses.length === 0) {
    if (compact) return null
    return (
      <a
        href="/onboarding"
        className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2.5 text-xs font-medium text-slate-600 transition hover:border-primary/50 hover:text-primary"
      >
        <span>هنوز کسب‌وکاری ندارید</span>
        <span className="font-semibold text-primary">ساخت</span>
      </a>
    )
  }

  if (compact) {
    return (
      <div className="relative">
        <select
          data-testid="mobile-workspace-switcher"
          aria-label="انتخاب کسب‌وکار فعال"
          value={allBusinessesMode ? '__all__' : activeBusiness?.id || ''}
          onChange={(e) => {
            if (e.target.value === '__all__') {
              setAllBusinessesMode(true)
            } else {
              setActiveBusinessId(e.target.value)
            }
          }}
          className="h-8 max-w-[145px] truncate rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 focus:border-primary focus:outline-none"
        >
          {businesses.length > 1 && (
            <option value="__all__">همهٔ کسب‌وکارها</option>
          )}
          {businesses.map((biz) => (
            <option key={biz.id} value={biz.id}>
              {biz.name}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="workspace-switcher-btn"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/60 px-3 py-2.5 text-start transition hover:bg-slate-100/80"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700">
            {allBusinessesMode ? (
              <Layers className="h-4 w-4 text-primary" aria-hidden />
            ) : (
              <Building2 className="h-4 w-4 text-primary" aria-hidden />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900">
              {allBusinessesMode
                ? 'همهٔ کسب‌وکارهای من'
                : activeBusiness?.name || 'انتخاب کسب‌وکار'}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {allBusinessesMode
                ? `${businesses.length} مجموعهٔ فعال`
                : [activeBusiness?.roleLabelFa, activeBusiness?.myBranchName]
                    .filter(Boolean)
                    .join(' · ')}
            </p>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>

      {open && (
        <div
          data-testid="workspace-switcher-menu"
          className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"
        >
          {businesses.length > 1 && (
            <button
              type="button"
              onClick={() => {
                setAllBusinessesMode(true)
                setOpen(false)
              }}
              className={`flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-start text-xs transition ${
                allBusinessesMode
                  ? 'bg-primary/5 font-bold text-primary'
                  : 'font-medium text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>همهٔ کسب‌وکارهای من</span>
            </button>
          )}
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
            {businesses.map((biz) => {
              const selected = !allBusinessesMode && activeBusiness?.id === biz.id
              return (
                <button
                  key={biz.id}
                  type="button"
                  data-testid={`workspace-option-${biz.id}`}
                  onClick={() => {
                    setActiveBusinessId(biz.id)
                    setOpen(false)
                  }}
                  className={`flex w-full flex-col px-3 py-2.5 text-start transition ${
                    selected
                      ? 'bg-primary/5 text-primary'
                      : 'text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate text-xs font-semibold">{biz.name}</span>
                  <span className="mt-0.5 truncate text-[11px] text-slate-500">
                    {biz.roleLabelFa}
                    {biz.myBranchName ? ` · ${biz.myBranchName}` : ''}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
