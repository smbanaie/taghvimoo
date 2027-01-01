// src/app/dashboard/clients/[id]/page.tsx
// Phase P3-1 — Client dossier: profile, booking history and private notes.
// AUTHOR_ONLY notes are filtered server-side and never reach this page when the
// viewer is not their author.
'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  FileText,
  Lock,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useWorkspace } from '@/components/dashboard/workspace-context'
import { formatJalali, toJalaliDisplay, toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

type Visibility = 'AUTHOR_ONLY' | 'BUSINESS_STAFF'

interface ClientSummary {
  key: string
  customerId: string | null
  name: string
  phone: string
  bookingsCount: number
  lastBookingAt: string | null
  totalPaidToman: number
  notesCount: number
  tags: string[]
}

interface DossierBooking {
  id: string
  serviceTitle: string
  staffName: string | null
  startTime: string
  jalaliDateFa: string
  status: string
  paymentMethod: string
  paymentStatus: string
  netAmountToman: number
}

interface NoteRecord {
  id: string
  authorName: string
  visibility: Visibility
  title: string
  content: string
  checklist: Array<{ id: string; text: string; done: boolean }>
  colorTag: string | null
  isArchived: boolean
  canEdit: boolean
  createdAt: string
}

const COLOR_OPTIONS: Array<{ value: string; label: string; className: string }> = [
  { value: 'slate', label: 'خاکستری', className: 'bg-slate-400' },
  { value: 'emerald', label: 'سبز', className: 'bg-emerald-500' },
  { value: 'amber', label: 'کهربایی', className: 'bg-amber-500' },
  { value: 'rose', label: 'سرخ', className: 'bg-rose-500' },
  { value: 'sky', label: 'آبی', className: 'bg-sky-500' },
  { value: 'violet', label: 'بنفش', className: 'bg-violet-500' },
]

function formatToman(value: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(value))} تومان`
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  try {
    return formatJalali(toJalaliDisplay(new Date(value)))
  } catch {
    return '—'
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'تاییدشده'
    case 'completed':
      return 'انجام‌شده'
    case 'no_show':
      return 'عدم حضور'
    case 'pending':
    case 'PENDING_APPROVAL':
      return 'در انتظار تایید'
    case 'cancelled':
      return 'لغوشده'
    case 'rejected':
      return 'ردشده'
    default:
      return status
  }
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'cancelled':
    case 'rejected':
      return 'bg-rose-50 text-rose-700'
    case 'no_show':
    case 'pending':
    case 'PENDING_APPROVAL':
      return 'bg-amber-50 text-amber-800'
    default:
      return 'bg-emerald-50 text-emerald-700'
  }
}

function ClientDossierContent({ clientKey }: { clientKey: string }) {
  const searchParams = useSearchParams()
  const businessId = searchParams.get('businessId') || ''
  const { businesses, myRole } = useWorkspace()
  const viewerRole =
    businesses.find((b) => b.id === businessId)?.myRole ?? myRole
  const isOperator = viewerRole === 'OPERATOR'

  const [client, setClient] = useState<ClientSummary | null>(null)
  const [bookings, setBookings] = useState<DossierBooking[]>([])
  const [notes, setNotes] = useState<NoteRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [visibility, setVisibility] = useState<Visibility>(
    isOperator ? 'BUSINESS_STAFF' : 'AUTHOR_ONLY',
  )
  const [colorTag, setColorTag] = useState('slate')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isOperator && visibility === 'AUTHOR_ONLY') {
      setVisibility('BUSINESS_STAFF')
    }
  }, [isOperator, visibility])

  const loadDossier = useCallback(async () => {
    if (!businessId) {
      setError('شناسهٔ کسب‌وکار در آدرس یافت نشد.')
      setLoading(false)
      return
    }
    const res = await fetch(
      `/api/v1/clients/${encodeURIComponent(clientKey)}?businessId=${encodeURIComponent(businessId)}`,
      { credentials: 'include' },
    )
    const data = await res.json()
    setLoading(false)
    if (!res.ok) {
      setError(data.error || 'پروندهٔ مشتری یافت نشد.')
      return
    }
    setClient(data.client)
    setBookings(Array.isArray(data.bookings) ? data.bookings : [])
    setNotes(Array.isArray(data.notes) ? data.notes : [])
  }, [businessId, clientKey])

  useEffect(() => {
    loadDossier()
  }, [loadDossier])

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!businessId || !title.trim() || !content.trim()) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const res = await fetch('/api/v1/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          businessId,
          clientKey,
          title: title.trim(),
          content: content.trim(),
          visibility,
          colorTag,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'خطا در ثبت یادداشت.')
        return
      }
      setTitle('')
      setContent('')
      setNotice('یادداشت با موفقیت ثبت شد.')
      await loadDossier()
    } catch {
      setError('خطا در اتصال به سرور.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (noteId: string) => {
    if (!businessId) return
    const res = await fetch(
      `/api/v1/notes/${encodeURIComponent(noteId)}?businessId=${encodeURIComponent(businessId)}`,
      { method: 'DELETE', credentials: 'include' },
    )
    if (res.ok) {
      setNotice('یادداشت حذف شد.')
      await loadDossier()
    } else {
      const data = await res.json().catch(() => ({}))
      setError(data.error || 'خطا در حذف یادداشت.')
    }
  }

  const sortedNotes = useMemo(
    () => [...notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [notes],
  )

  if (loading) {
    return <div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>
  }

  if (!client) {
    return (
      <div className="surface p-8 text-center text-sm text-slate-600">
        {error || 'پروندهٔ مشتری یافت نشد.'}
        <div className="mt-4">
          <Link href="/dashboard/clients" className="text-sm font-semibold text-primary">
            {fa.clients.backToClients}
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Link
        href={`/dashboard/clients?businessId=${encodeURIComponent(businessId)}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-primary"
      >
        <ArrowRight className="h-4 w-4" aria-hidden />
        {fa.clients.backToClients}
      </Link>

      <div className="surface p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900" data-testid="dossier-client-name">
              {client.name}
            </h1>
            <p className="mt-1 font-mono text-sm text-slate-500" dir="ltr">
              {toPersianDigits(client.phone)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-semibold text-slate-700">
              {fa.clients.bookingsCount}: {toPersianDigits(String(client.bookingsCount))}
            </span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">
              {fa.clients.totalPaid}: {formatToman(client.totalPaidToman)}
            </span>
            <span className="rounded-full bg-primary/10 px-3 py-1 font-semibold text-primary">
              {fa.clients.lastVisit}: {formatDate(client.lastBookingAt)}
            </span>
          </div>
        </div>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
        {/* Notes column */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">{fa.clients.notesTitle}</h2>
            <span className="text-xs text-slate-500">
              {toPersianDigits(String(sortedNotes.length))}
            </span>
          </div>

          <form onSubmit={handleCreate} className="surface space-y-3 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              {fa.notes.newNote}
            </div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={fa.notes.titleLabel}
              className="field"
              required
              data-testid="note-title-input"
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={fa.notes.contentLabel}
              className="field min-h-[110px] resize-y"
              required
              data-testid="note-content-input"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="field-label">{fa.notes.visibilityLabel}</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Visibility)}
                  className="field"
                  data-testid="note-visibility-select"
                >
                  {!isOperator && (
                    <option value="AUTHOR_ONLY">{fa.notes.visibilityAuthorOnly}</option>
                  )}
                  <option value="BUSINESS_STAFF">{fa.notes.visibilityBusinessStaff}</option>
                </select>
              </div>
              <div>
                <label className="field-label">{fa.notes.colorLabel}</label>
                <div className="flex items-center gap-2 pt-2">
                  {COLOR_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-label={option.label}
                      aria-pressed={colorTag === option.value}
                      onClick={() => setColorTag(option.value)}
                      className={`h-7 w-7 rounded-full ${option.className} transition ${
                        colorTag === option.value
                          ? 'ring-2 ring-slate-900 ring-offset-2'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <p className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-500">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              {fa.notes.privateNotice}
            </p>
            <Button type="submit" disabled={saving} data-testid="note-save-btn">
              {saving ? fa.notes.saving : fa.notes.save}
            </Button>
          </form>

          {sortedNotes.length === 0 ? (
            <div className="surface p-8 text-center text-sm text-slate-500">
              <FileText className="mx-auto h-8 w-8 text-slate-400" aria-hidden />
              <p className="mt-2">{fa.clients.noNotes}</p>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedNotes.map((note) => (
                <article
                  key={note.id}
                  className="surface p-5"
                  data-testid="note-card"
                  data-visibility={note.visibility}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          COLOR_OPTIONS.find((c) => c.value === note.colorTag)?.className ??
                          'bg-slate-300'
                        }`}
                        aria-hidden
                      />
                      <h3 className="truncate text-sm font-bold text-slate-900">{note.title}</h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        note.visibility === 'AUTHOR_ONLY'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      {note.visibility === 'AUTHOR_ONLY' ? (
                        <Lock className="h-3 w-3" aria-hidden />
                      ) : (
                        <Users className="h-3 w-3" aria-hidden />
                      )}
                      {note.visibility === 'AUTHOR_ONLY'
                        ? fa.notes.authorOnlyBadge
                        : fa.notes.businessStaffBadge}
                    </span>
                  </div>

                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
                    {note.content}
                  </p>

                  {note.checklist.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {note.checklist.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center gap-2 text-xs text-slate-600"
                        >
                          <CheckCircle2
                            className={`h-3.5 w-3.5 ${
                              item.done ? 'text-emerald-600' : 'text-slate-300'
                            }`}
                            aria-hidden
                          />
                          <span className={item.done ? 'line-through opacity-70' : ''}>
                            {item.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
                    <span>
                      {fa.notes.writtenBy}: {note.authorName} · {formatDate(note.createdAt)}
                    </span>
                    {note.canEdit && (
                      <button
                        type="button"
                        onClick={() => handleDelete(note.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-red-600 transition hover:bg-red-50"
                        data-testid="note-delete-btn"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                        {fa.notes.delete}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Booking history column */}
        <div className="space-y-4">
          <h2 className="text-base font-bold text-slate-900">{fa.clients.bookingsTitle}</h2>
          {bookings.length === 0 ? (
            <div className="surface p-6 text-center text-sm text-slate-500">
              {fa.clients.noBookings}
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => (
                <div key={booking.id} className="surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {booking.serviceTitle}
                    </p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(booking.status)}`}
                    >
                      {statusLabel(booking.status)}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                    {booking.jalaliDateFa || formatDate(booking.startTime)}
                    {booking.staffName ? ` · ${booking.staffName}` : ''}
                  </p>
                  <p className="mt-1 text-xs font-semibold tabular-nums text-slate-700">
                    {formatToman(booking.netAmountToman)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ClientDossierPage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={<div className="surface p-8 text-center text-sm text-slate-500">در حال بارگذاری...</div>}
    >
      <ClientDossierContent clientKey={decodeURIComponent(params.id)} />
    </Suspense>
  )
}
