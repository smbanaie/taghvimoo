// src/components/dashboard/pending-invites-banner.tsx
'use client'

import { useState } from 'react'
import { Check, Mail, X } from 'lucide-react'
import { useWorkspace } from './workspace-context'
import { getRoleLabelFa } from '@/lib/auth/capabilities'

export function PendingInvitesBanner() {
  const { pendingInvites, refreshWorkspaces, setActiveBusinessId, revokedNotice, clearRevokedNotice } =
    useWorkspace()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const handleRespond = async (inviteId: string, businessId: string, decision: 'ACCEPT' | 'DECLINE') => {
    setBusyId(inviteId)
    setFeedback(null)
    try {
      const res = await fetch(`/api/v1/invitations/${inviteId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ decision }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setFeedback(data.error || 'خطا در ثبت پاسخ دعوت‌نامه.')
        return
      }
      await refreshWorkspaces()
      if (decision === 'ACCEPT') {
        setActiveBusinessId(businessId)
        setFeedback('دعوت‌نامه پذیرفته شد و دسترسی شما فعال گردید.')
      } else {
        setFeedback('دعوت‌نامه رد شد.')
      }
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      {revokedNotice && (
        <div
          data-testid="access-revoked-banner"
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <span>{revokedNotice}</span>
          <button
            type="button"
            onClick={clearRevokedNotice}
            className="shrink-0 rounded-lg p-1 text-amber-700 hover:bg-amber-100"
            aria-label="بستن"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {feedback && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          {feedback}
        </div>
      )}

      {pendingInvites.length > 0 && (
        <div
          data-testid="pending-invites-banner"
          className="mb-5 space-y-2 rounded-2xl border border-slate-200/90 bg-white p-4"
        >
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
            <Mail className="h-4 w-4 text-primary" aria-hidden />
            <span>دعوت‌نامه‌های همکاری در انتظار پاسخ ({pendingInvites.length})</span>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {inv.businessName || 'کسب‌وکار'}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    نقش پیشنهادی: {inv.roleLabelFa || getRoleLabelFa(inv.role)}
                    {inv.branchName ? ` · شعبه: ${inv.branchName}` : ' · همه شعب'}
                    {inv.invitedByName ? ` · دعوت توسط: ${inv.invitedByName}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    data-testid={`accept-invite-${inv.id}`}
                    onClick={() => handleRespond(inv.id, inv.businessId, 'ACCEPT')}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-white transition hover:bg-primary/90 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    پذیرش
                  </button>
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    data-testid={`decline-invite-${inv.id}`}
                    onClick={() => handleRespond(inv.id, inv.businessId, 'DECLINE')}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    رد
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
