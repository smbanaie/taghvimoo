// src/components/dashboard/access-denied.tsx
'use client'

import { ShieldAlert } from 'lucide-react'
import { getDefaultHomeForRole, getRoleLabelFa } from '@/lib/auth/capabilities'
import { useWorkspace } from './workspace-context'

export function AccessDenied({
  title = 'دسترسی به این بخش برای نقش شما مجاز نیست',
  description,
}: {
  title?: string
  description?: string
}) {
  const { activeBusiness, myRole } = useWorkspace()
  const fallbackHref = getDefaultHomeForRole(myRole)

  return (
    <div
      data-testid="access-denied-panel"
      className="mx-auto my-8 max-w-lg rounded-2xl border border-slate-200/90 bg-white p-8 text-center"
    >
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-amber-200 bg-amber-50 text-amber-700">
        <ShieldAlert className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="mt-4 text-base font-bold text-slate-900">{title}</h2>
      <p className="mt-2 text-xs leading-6 text-slate-500">
        {description ||
          `نقش فعلی شما در «${activeBusiness?.name || 'این کسب‌وکار'}» (${getRoleLabelFa(
            myRole || 'STAFF',
          )}) اجازهٔ مشاهده یا تغییر این بخش را ندارد.`}
      </p>
      <a
        href={fallbackHref}
        className="mt-5 inline-flex h-9 items-center justify-center rounded-xl bg-primary px-4 text-xs font-semibold text-white transition hover:bg-primary/90"
      >
        بازگشت به بخش مجاز
      </a>
    </div>
  )
}
