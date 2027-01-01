// src/app/dashboard/staff/page.tsx
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  Clock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  canActorManageMember,
  getGrantableRolesForActor,
  getRoleLabelFa,
  isBranchScopedMember,
} from '@/lib/auth/capabilities'
import type {
  BranchRecord,
  BusinessInvitationRecord,
  BusinessMemberRecord,
  BusinessMemberRoleValue,
} from '@/lib/tenants/types'
import { fa } from '@/lib/translations/fa'
import { useWorkspace } from '@/components/dashboard/workspace-context'

const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه']

type StaffWithAvailability = BusinessMemberRecord & {
  roleLabelFa?: string
  availability?: Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>
}

type InviteWithLabel = BusinessInvitationRecord & { roleLabelFa?: string }

const INVITE_STATUS_FA: Record<string, string> = {
  PENDING: 'در انتظار پذیرش',
  ACCEPTED: 'پذیرفته‌شده',
  DECLINED: 'ردشده',
  REVOKED: 'لغوشده',
  EXPIRED: 'منقضی‌شده',
}

export default function StaffPage() {
  const {
    activeBusiness,
    activeBusinessId,
    myRole,
    myBranchId,
    loadingWorkspaces,
    refreshWorkspaces,
  } = useWorkspace()

  const [tab, setTab] = useState<'members' | 'invitations'>('members')
  const [branches, setBranches] = useState<BranchRecord[]>([])
  const [staff, setStaff] = useState<StaffWithAvailability[]>([])
  const [invitations, setInvitations] = useState<InviteWithLabel[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const grantableRoles = useMemo(() => getGrantableRolesForActor(myRole), [myRole])
  const actorIsBranchScoped = useMemo(
    () => (myRole ? isBranchScopedMember({ role: myRole, branchId: myBranchId }) : false),
    [myRole, myBranchId],
  )

  const [inviteForm, setInviteForm] = useState({
    displayName: '',
    specialtyTitle: '',
    phoneNumber: '',
    branchId: '',
    role: 'OPERATOR' as Exclude<BusinessMemberRoleValue, 'OWNER'>,
    isBookable: false,
  })

  const [editingHoursMember, setEditingHoursMember] = useState<StaffWithAvailability | null>(null)
  const [hoursDraft, setHoursDraft] = useState<
    Array<{ weekday: number; startTime: string; endTime: string; isActive: boolean }>
  >([])

  const [transferOpen, setTransferOpen] = useState(false)
  const [transferTargetId, setTransferTargetId] = useState('')
  const [transferDemoteTo, setTransferDemoteTo] = useState<'ADMIN' | 'OWNER'>('ADMIN')
  const [transferConfirmChecked, setTransferConfirmChecked] = useState(false)

  useEffect(() => {
    if (grantableRoles.length > 0 && !grantableRoles.includes(inviteForm.role)) {
      const nextRole = grantableRoles[grantableRoles.length - 1] as Exclude<
        BusinessMemberRoleValue,
        'OWNER'
      >
      setInviteForm((prev) => ({
        ...prev,
        role: nextRole,
        isBookable: nextRole === 'STAFF',
      }))
    }
  }, [grantableRoles, inviteForm.role])

  useEffect(() => {
    if (actorIsBranchScoped && myBranchId) {
      setInviteForm((prev) => ({ ...prev, branchId: myBranchId }))
    }
  }, [actorIsBranchScoped, myBranchId])

  const loadBizData = useCallback(async (businessId: string) => {
    if (!businessId) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [bRes, sRes, iRes] = await Promise.all([
        fetch(`/api/v1/businesses/${businessId}/branches`, { credentials: 'include' }),
        fetch(`/api/v1/businesses/${businessId}/staff`, { credentials: 'include' }),
        fetch(`/api/v1/businesses/${businessId}/invitations`, { credentials: 'include' }),
      ])
      const bData = bRes.ok ? await bRes.json() : { branches: [] }
      const sData = sRes.ok ? await sRes.json() : { staff: [] }
      const iData = iRes.ok ? await iRes.json() : { invitations: [] }
      setBranches(Array.isArray(bData.branches) ? bData.branches : [])
      setStaff(Array.isArray(sData.staff) ? sData.staff : [])
      setInvitations(Array.isArray(iData.invitations) ? iData.invitations : [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (loadingWorkspaces) return
    void loadBizData(activeBusinessId)
  }, [activeBusinessId, loadingWorkspaces, loadBizData])

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeBusinessId || !inviteForm.displayName.trim() || !inviteForm.phoneNumber.trim()) {
      return
    }
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${activeBusinessId}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          displayName: inviteForm.displayName.trim(),
          specialtyTitle: inviteForm.specialtyTitle.trim() || undefined,
          phoneNumber: inviteForm.phoneNumber.trim(),
          branchId: actorIsBranchScoped ? myBranchId : inviteForm.branchId || null,
          role: inviteForm.role,
          isBookable: inviteForm.isBookable,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'خطا در ارسال دعوت‌نامه.')
        return
      }
      await loadBizData(activeBusinessId)
      setInviteForm((prev) => ({
        ...prev,
        displayName: '',
        specialtyTitle: '',
        phoneNumber: '',
      }))
      setTab('invitations')
      setMessage('دعوت‌نامه با موفقیت ثبت شد. کاربر پس از ورود با شماره همراه خود آن را می‌پذیرد.')
    } finally {
      setSaving(false)
    }
  }

  const handleResendInvite = async (inviteId: string) => {
    if (!activeBusinessId) return
    setError(null)
    setMessage(null)
    const res = await fetch(`/api/v1/businesses/${activeBusinessId}/invitations/${inviteId}`, {
      method: 'PATCH',
      credentials: 'include',
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(data.error || 'خطا در ارسال مجدد دعوت‌نامه.')
      return
    }
    await loadBizData(activeBusinessId)
    setMessage('اعتبار دعوت‌نامه تمدید و مجدداً ارسال شد.')
  }

  const handleRevokeInvite = async (inviteId: string) => {
    if (!activeBusinessId) return
    setError(null)
    setMessage(null)
    const res = await fetch(`/api/v1/businesses/${activeBusinessId}/invitations/${inviteId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      setError(data.error || 'خطا در لغو دعوت‌نامه.')
      return
    }
    await loadBizData(activeBusinessId)
    setMessage('دعوت‌نامه لغو شد.')
  }

  const handleUpdateMember = async (
    member: StaffWithAvailability,
    patch: Partial<Pick<BusinessMemberRecord, 'role' | 'branchId' | 'isActive' | 'isBookable'>>,
    successMsg: string,
  ) => {
    if (!activeBusinessId) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${activeBusinessId}/staff/${member.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(patch),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'خطا در بروزرسانی اطلاعات عضو.')
        return
      }
      await loadBizData(activeBusinessId)
      setMessage(successMsg)
    } finally {
      setSaving(false)
    }
  }

  const handleTransferOwnership = async () => {
    if (!activeBusinessId || !transferTargetId || !transferConfirmChecked) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(`/api/v1/businesses/${activeBusinessId}/transfer-ownership`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetMemberId: transferTargetId,
          demotePreviousOwnerTo: transferDemoteTo,
          confirmText: 'TRANSFER',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'انتقال مالکیت انجام نشد.')
        return
      }
      setTransferOpen(false)
      setTransferTargetId('')
      setTransferConfirmChecked(false)
      await refreshWorkspaces()
      await loadBizData(activeBusinessId)
      setMessage('مالکیت کسب‌وکار با موفقیت منتقل شد و در گزارش امنیتی ثبت گردید.')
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
    if (!editingHoursMember || !activeBusinessId) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/v1/businesses/${activeBusinessId}/staff/${editingHoursMember.id}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ rules: hoursDraft }),
        },
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error || 'خطا در ذخیره برنامه زمانی.')
        return
      }
      await loadBizData(activeBusinessId)
      setEditingHoursMember(null)
      setMessage('ساعات کاری عضو بروزرسانی شد.')
    } finally {
      setSaving(false)
    }
  }

  const eligibleAdmins = staff.filter(
    (m) => m.isActive && m.role === 'ADMIN' && m.id !== activeBusiness?.myMemberId,
  )

  const pendingInviteCount = invitations.filter((i) => i.status === 'PENDING').length

  if (loadingWorkspaces || loading) return null

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">تیم، نقش‌ها و دعوت‌نامه‌ها</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{fa.staff.title}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeBusiness
              ? `مدیریت تیم «${activeBusiness.name}»${
                  activeBusiness.myBranchName ? ` · محدوده: ${activeBusiness.myBranchName}` : ''
                }`
              : fa.staff.subtitle}
          </p>
        </div>

        {myRole === 'OWNER' && eligibleAdmins.length > 0 && (
          <Button
            type="button"
            variant="outline"
            data-testid="open-transfer-ownership-btn"
            onClick={() => setTransferOpen(true)}
            className="gap-1.5"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden />
            انتقال مالکیت
          </Button>
        )}
      </div>

      {error && (
        <div
          data-testid="staff-error"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {message && (
        <div
          data-testid="staff-success"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
        >
          {message}
        </div>
      )}

      {!activeBusiness ? (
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
          {grantableRoles.length > 0 && (
            <form onSubmit={handleSendInvite} className="surface space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Mail className="h-4 w-4 text-primary" aria-hidden />
                  ارسال دعوت‌نامه عضو جدید (ادمین، مدیر شعبه، اپراتور یا متخصص)
                </h2>
                <span className="text-[11px] text-slate-500">
                  عضویت فقط پس از پذیرش توسط شماره همراه دعوت‌شده فعال می‌شود.
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="field-label">نام و نام خانوادگی</label>
                  <input
                    data-testid="invite-display-name"
                    value={inviteForm.displayName}
                    onChange={(e) => setInviteForm({ ...inviteForm, displayName: e.target.value })}
                    placeholder="مثلاً: یلدا فرهادی"
                    className="field"
                    required
                  />
                </div>
                <div>
                  <label className="field-label">شماره همراه</label>
                  <input
                    data-testid="invite-phone"
                    value={inviteForm.phoneNumber}
                    onChange={(e) => setInviteForm({ ...inviteForm, phoneNumber: e.target.value })}
                    placeholder="۰۹۱۲۱۲۳۴۵۶۷"
                    className="field text-right tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="field-label">نقش و سطح دسترسی</label>
                  <select
                    data-testid="invite-role-select"
                    value={inviteForm.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as Exclude<BusinessMemberRoleValue, 'OWNER'>
                      setInviteForm({
                        ...inviteForm,
                        role: nextRole,
                        isBookable: nextRole === 'STAFF',
                      })
                    }}
                    className="field"
                  >
                    {grantableRoles.map((r) => (
                      <option key={r} value={r}>
                        {getRoleLabelFa(r)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">عنوان شغلی (اختیاری)</label>
                  <input
                    value={inviteForm.specialtyTitle}
                    onChange={(e) =>
                      setInviteForm({ ...inviteForm, specialtyTitle: e.target.value })
                    }
                    placeholder="مثلاً: مسئول پذیرش"
                    className="field"
                  />
                </div>
                <div>
                  <label className="field-label">محدودهٔ شعبه</label>
                  <select
                    value={actorIsBranchScoped ? myBranchId || '' : inviteForm.branchId}
                    disabled={actorIsBranchScoped}
                    onChange={(e) => setInviteForm({ ...inviteForm, branchId: e.target.value })}
                    className="field disabled:bg-slate-50"
                  >
                    {!actorIsBranchScoped && <option value="">همه شعب</option>}
                    {branches
                      .filter((br) => !actorIsBranchScoped || br.id === myBranchId)
                      .map((br) => (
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
                    checked={inviteForm.isBookable}
                    onChange={(e) => setInviteForm({ ...inviteForm, isBookable: e.target.checked })}
                  />
                  نمایش در تقویم رزرو آنلاین مشتریان (قابل رزرو)
                </label>
                <Button type="submit" disabled={saving} data-testid="send-invite-btn">
                  {saving ? 'در حال ارسال...' : 'ارسال دعوت‌نامه'}
                </Button>
              </div>
            </form>
          )}

          {/* Tabs */}
          <div className="flex gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setTab('members')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === 'members'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              اعضای فعال و غیرفعال ({staff.length})
            </button>
            <button
              type="button"
              data-testid="tab-invitations"
              onClick={() => setTab('invitations')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tab === 'invitations'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              دعوت‌نامه‌ها ({pendingInviteCount} در انتظار)
            </button>
          </div>

          {transferOpen && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4">
              <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
                  <h2 className="text-base font-bold text-slate-900">انتقال مالکیت کسب‌وکار</h2>
                </div>
                <p className="text-xs leading-6 text-slate-600">
                  مالکیت «{activeBusiness.name}» به یکی از مدیران فعال منتقل می‌شود و این عملیات
                  در گزارش‌های امنیتی ثبت می‌گردد.
                </p>

                <div>
                  <label className="field-label">انتخاب مدیر (ادمین) مقصد</label>
                  <select
                    value={transferTargetId}
                    onChange={(e) => setTransferTargetId(e.target.value)}
                    className="field"
                  >
                    <option value="">انتخاب کنید...</option>
                    {eligibleAdmins.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.phoneNumber})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label">نقش جدید شما پس از انتقال</label>
                  <select
                    value={transferDemoteTo}
                    onChange={(e) => setTransferDemoteTo(e.target.value as 'ADMIN' | 'OWNER')}
                    className="field"
                  >
                    <option value="ADMIN">مدیر همکار (ادمین)</option>
                    <option value="OWNER">حفظ به عنوان مالک مشترک (Co-Owner)</option>
                  </select>
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={transferConfirmChecked}
                    onChange={(e) => setTransferConfirmChecked(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    تایید می‌کنم که پیامدهای انتقال مالکیت را می‌پذیرم و این تغییر به‌صورت ثبت‌شده
                    انجام می‌شود.
                  </span>
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setTransferOpen(false)
                      setTransferConfirmChecked(false)
                    }}
                  >
                    انصراف
                  </Button>
                  <Button
                    type="button"
                    disabled={saving || !transferTargetId || !transferConfirmChecked}
                    onClick={handleTransferOwnership}
                  >
                    تایید نهایی انتقال
                  </Button>
                </div>
              </div>
            </div>
          )}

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

          {tab === 'members' ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {staff.map((m) => {
                const branchName = branches.find((b) => b.id === m.branchId)?.name || 'همه شعب'
                const canManage =
                  myRole && activeBusiness.myMemberId
                    ? canActorManageMember({
                        actor: {
                          id: activeBusiness.myMemberId,
                          userId: '',
                          role: myRole,
                          branchId: myBranchId,
                        },
                        target: m,
                      }).allowed
                    : false
                const isSelf = m.id === activeBusiness.myMemberId

                return (
                  <div
                    key={m.id}
                    data-testid={`member-card-${m.id}`}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-5 ${
                      m.isActive ? 'border-slate-200/80' : 'border-slate-200 bg-slate-50/70 opacity-75'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-slate-900">
                            {m.displayName}
                            {isSelf ? ' (شما)' : ''}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {m.roleLabelFa || getRoleLabelFa(m.role)} · {branchName}
                          </p>
                          {m.specialtyTitle && (
                            <p className="mt-0.5 text-[11px] text-slate-400">{m.specialtyTitle}</p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 text-xs font-medium ${
                            !m.isActive
                              ? 'text-red-600'
                              : m.isBookable
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {!m.isActive ? 'غیرفعال' : m.isBookable ? 'قابل رزرو' : 'مدیریتی / پذیرش'}
                        </span>
                      </div>

                      {m.phoneNumber && (
                        <p className="mt-2 text-xs tabular-nums text-slate-500" dir="ltr">
                          {m.phoneNumber}
                        </p>
                      )}

                      {canManage && !isSelf && m.role !== 'OWNER' && grantableRoles.length > 0 && (
                        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
                          <select
                            aria-label={`تغییر نقش ${m.displayName}`}
                            value={m.role}
                            disabled={saving}
                            onChange={(e) =>
                              handleUpdateMember(
                                m,
                                { role: e.target.value as BusinessMemberRoleValue },
                                `نقش «${m.displayName}» به ${getRoleLabelFa(e.target.value)} تغییر یافت.`,
                              )
                            }
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                          >
                            {!grantableRoles.includes(m.role) && (
                              <option value={m.role}>{getRoleLabelFa(m.role)}</option>
                            )}
                            {grantableRoles.map((r) => (
                              <option key={r} value={r}>
                                {getRoleLabelFa(r)}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label={`تغییر شعبه ${m.displayName}`}
                            value={m.branchId || ''}
                            disabled={saving || actorIsBranchScoped}
                            onChange={(e) =>
                              handleUpdateMember(
                                m,
                                { branchId: e.target.value || null },
                                `شعبهٔ «${m.displayName}» بروزرسانی شد.`,
                              )
                            }
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 disabled:bg-slate-50"
                          >
                            {!actorIsBranchScoped && <option value="">همه شعب</option>}
                            {branches.map((br) => (
                              <option key={br.id} value={br.id}>
                                {br.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-xs tabular-nums text-slate-500">
                        {(m.availability ?? []).filter((a) => a.isActive).length} روز کاری فعال
                      </span>
                      <div className="flex items-center gap-2">
                        {m.isBookable && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openHoursEditor(m)}
                          >
                            <Clock className="ml-1 h-3.5 w-3.5" aria-hidden />
                            ساعت کاری
                          </Button>
                        )}
                        {canManage && !isSelf && m.role !== 'OWNER' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={saving}
                            onClick={() =>
                              handleUpdateMember(
                                m,
                                { isActive: !m.isActive },
                                m.isActive
                                  ? `دسترسی «${m.displayName}» غیرفعال شد.`
                                  : `دسترسی «${m.displayName}» مجدداً فعال شد.`,
                              )
                            }
                            className={m.isActive ? 'text-red-600 hover:bg-red-50' : 'text-emerald-700'}
                          >
                            {m.isActive ? (
                              <>
                                <UserX className="ml-1 h-3.5 w-3.5" aria-hidden />
                                غیرفعال
                              </>
                            ) : (
                              <>
                                <UserCheck className="ml-1 h-3.5 w-3.5" aria-hidden />
                                فعال‌سازی
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="table-shell">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="table-head">
                    <tr>
                      <th className="px-4 py-3 text-right font-medium">نام</th>
                      <th className="px-4 py-3 text-right font-medium">شماره همراه</th>
                      <th className="px-4 py-3 text-right font-medium">نقش</th>
                      <th className="px-4 py-3 text-right font-medium">شعبه</th>
                      <th className="px-4 py-3 text-right font-medium">وضعیت</th>
                      <th className="px-4 py-3 text-right font-medium">عملیات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invitations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                          هنوز دعوت‌نامه‌ای ارسال نشده است.
                        </td>
                      </tr>
                    ) : (
                      invitations.map((inv) => (
                        <tr key={inv.id} className="table-row">
                          <td className="px-4 py-3 font-medium text-slate-900">{inv.displayName}</td>
                          <td className="px-4 py-3 tabular-nums text-slate-600" dir="ltr">
                            {inv.phoneNumber}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {inv.roleLabelFa || getRoleLabelFa(inv.role)}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {inv.branchName || 'همه شعب'}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-700">
                            {INVITE_STATUS_FA[inv.status] || inv.status}
                          </td>
                          <td className="px-4 py-3">
                            {inv.status !== 'ACCEPTED' && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleResendInvite(inv.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                                >
                                  <RefreshCw className="h-3 w-3" aria-hidden />
                                  تمدید
                                </button>
                                {inv.status === 'PENDING' && (
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeInvite(inv.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50"
                                  >
                                    <Trash2 className="h-3 w-3" aria-hidden />
                                    لغو
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
