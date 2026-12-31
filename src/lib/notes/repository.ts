// src/lib/notes/repository.ts
// Phase P3-1 — Private consultant / business notes and client dossiers.
//
// Security invariants (see AGENTS.md §2.4):
//  - Every read/write verifies the actor is an active member of the business.
//  - NOTES WITH visibility = AUTHOR_ONLY ARE NEVER RETURNED TO ANYONE EXCEPT
//    THEIR AUTHOR (not even to the business owner).
//  - Notes are never exposed through any customer-facing or public endpoint;
//    all routes below are business-dashboard only.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { findOrCreateUserByPhoneInMemory, findUserByIdInMemory, findUserByPhoneInMemory } from '@/lib/auth/user-store'
import { toLatinDigits } from '@/lib/jalali/adapter'
import { normalizeIranianPhone, toNationalIranianPhone } from '@/lib/phone'
import { listAllBookingsInMemory } from '@/lib/bookings/store'
import { requireBusinessRole } from '@/lib/tenants/repository'
import type { BusinessMemberRoleValue, BusinessMemberRecord } from '@/lib/tenants/types'
import { getNotesMemState } from './store'
import type { ClientNoteMemoryRecord } from './store'
import type {
  ClientDossier,
  ClientDossierBooking,
  ClientNoteRecord,
  ClientSummary,
  NoteChecklistItem,
  NoteVisibilityValue,
} from './types'

const ADMIN_ROLES = new Set<BusinessMemberRoleValue>(['OWNER', 'ADMIN'])

const COLOR_TAGS = new Set([
  'slate',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
])

const MAX_NOTES_PER_CLIENT = 500

export function normalizeClientPhone(input: string): string {
  // NOTE: `\d` only matches ASCII digits, so convert Persian/Arabic digits first.
  const latin = toLatinDigits(input || '')
  if (!/\d/.test(latin)) return ''
  return toNationalIranianPhone(latin)
}

export function buildClientKey(customerId: string | null | undefined, phone: string): string {
  if (customerId) return `u-${customerId}`
  return `p-${normalizeClientPhone(phone)}`
}

function parseClientKey(key: string): { customerId: string | null; phone: string } {
  if (key.startsWith('u-')) return { customerId: key.slice(2), phone: '' }
  if (key.startsWith('p-')) return { customerId: null, phone: normalizeClientPhone(key.slice(2)) }
  // Tolerate a bare national mobile number for API ergonomics.
  const national = normalizeClientPhone(key)
  if (national.length === 11 && national.startsWith('0')) return { customerId: null, phone: national }
  return { customerId: key, phone: '' }
}

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`
}

export function maskClientPhone(phone: string): string {
  return maskPhone(phone)
}

function canSeeNote(
  note: { visibility: NoteVisibilityValue; authorMemberId: string },
  member: BusinessMemberRecord,
): boolean {
  if (member.role === 'OPERATOR') return note.visibility === 'BUSINESS_STAFF'
  return note.visibility === 'BUSINESS_STAFF' || note.authorMemberId === member.id
}

export function canEditNote(
  note: { visibility: NoteVisibilityValue; authorMemberId: string },
  member: BusinessMemberRecord,
): boolean {
  if (member.role === 'OPERATOR') {
    return note.visibility === 'BUSINESS_STAFF' && note.authorMemberId === member.id
  }
  if (note.authorMemberId === member.id) return true
  return note.visibility === 'BUSINESS_STAFF' && ADMIN_ROLES.has(member.role)
}

function parseChecklist(json: unknown): NoteChecklistItem[] {
  if (!Array.isArray(json)) return []
  return json
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item, index) => ({
      id: typeof item.id === 'string' ? item.id : `item-${index}`,
      text: typeof item.text === 'string' ? item.text : '',
      done: item.done === true,
    }))
    .filter((item) => item.text.trim().length > 0)
}

function parseAttachments(json: unknown): string[] {
  if (!Array.isArray(json)) return []
  return json.map((v) => (typeof v === 'string' ? v : '')).filter(Boolean)
}

interface AggregatedClient {
  summary: ClientSummary
  bookings: ClientDossierBooking[]
}

interface RawBooking {
  id: string
  customerId: string | null
  customerName: string | null
  attendeeName: string
  attendeePhone: string
  eventTitle: string
  staffName: string | null
  startTime: Date
  jalaliDateFa: string
  status: string
  paymentMethod: string
  paymentStatus: string
  netAmountToman: number
}

async function collectBookingsForBusiness(businessId: string): Promise<RawBooking[]> {
  if (!(await isDatabaseReady())) {
    return listAllBookingsInMemory()
      .filter((b) => b.businessId === businessId)
      .map((b) => ({
        id: b.id,
        customerId: b.customerId ?? null,
        customerName: null,
        attendeeName: b.attendeeName,
        attendeePhone: b.attendeePhone,
        eventTitle: b.eventTitle,
        staffName: b.staffName ?? null,
        startTime: b.startTime,
        jalaliDateFa: b.jalaliDateFa,
        status: b.status,
        paymentMethod: b.paymentMethod ?? 'FREE',
        paymentStatus: b.paymentStatus ?? 'UNPAID',
        netAmountToman: b.netAmountToman ?? 0,
      }))
  }

  const rows = await prisma.booking.findMany({
    where: { businessId },
    select: {
      id: true,
      customerId: true,
      attendeeName: true,
      attendeePhone: true,
      startTime: true,
      jalaliDateFa: true,
      status: true,
      paymentMethod: true,
      paymentStatus: true,
      netAmountToman: true,
      eventType: { select: { title: true, titleFa: true } },
      staffMember: { select: { displayName: true } },
      customer: { select: { id: true, name: true } },
    },
    orderBy: { startTime: 'desc' },
  })

  return rows.map((b) => ({
    id: b.id,
    customerId: b.customerId,
    customerName: b.customer?.name ?? null,
    attendeeName: b.attendeeName,
    attendeePhone: b.attendeePhone,
    eventTitle: b.eventType?.titleFa || b.eventType?.title || 'خدمت',
    staffName: b.staffMember?.displayName ?? null,
    startTime: b.startTime,
    jalaliDateFa: b.jalaliDateFa || '',
    status: b.status,
    paymentMethod: b.paymentMethod,
    paymentStatus: b.paymentStatus,
    netAmountToman: b.netAmountToman ?? 0,
  }))
}

async function visibleNotesForBusiness(
  businessId: string,
  member: BusinessMemberRecord,
): Promise<ClientNoteRecord[]> {
  const notes: ClientNoteRecord[] = []

  if (!(await isDatabaseReady())) {
    for (const n of Array.from(getNotesMemState().values())) {
      if (n.businessId !== businessId || n.deletedAt) continue
      if (!canSeeNote(n, member)) continue
      notes.push({
        ...n,
        canEdit: canEditNote(n, member),
        customerName: n.customerName,
        customerKey: n.customerKey,
      })
    }
    return notes.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  }

  const rows = await prisma.clientNote.findMany({
    where: { businessId, deletedAt: null },
    include: {
      authorMember: { select: { id: true, displayName: true } },
      customer: { select: { id: true, name: true, phoneNumber: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_NOTES_PER_CLIENT,
  })

  for (const row of rows) {
    const visibility = row.visibility as NoteVisibilityValue
    if (!canSeeNote({ visibility, authorMemberId: row.authorMemberId }, member)) continue
    notes.push({
      id: row.id,
      businessId: row.businessId,
      authorMemberId: row.authorMemberId,
      authorName: row.authorMember.displayName,
      customerId: row.customerId,
      customerKey: buildClientKey(row.customerId, row.customer.phoneNumber),
      customerName: row.customer.name || row.customer.phoneNumber,
      bookingId: row.bookingId,
      visibility,
      title: row.title,
      content: row.content,
      checklist: parseChecklist(row.checklistJson),
      colorTag: row.colorTag,
      attachments: parseAttachments(row.attachmentsJson),
      isArchived: row.isArchived,
      canEdit: canEditNote({ visibility, authorMemberId: row.authorMemberId }, member),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })
  }

  return notes
}

async function resolveClientUserIdsByPhone(
  phones: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (phones.length === 0) return map
  if (!(await isDatabaseReady())) {
    return map
  }
  // Users are stored as `+98XXXXXXXXXX`; keep a canonical -> national bridge.
  const canonicalToNational = new Map<string, string>()
  for (const p of phones) canonicalToNational.set(normalizeIranianPhone(p), p)
  const users = await prisma.user.findMany({
    where: { phoneNumber: { in: Array.from(canonicalToNational.keys()) } },
    select: { id: true, phoneNumber: true },
  })
  for (const u of users) {
    const national = canonicalToNational.get(u.phoneNumber)
    if (national) map.set(national, u.id)
  }
  return map
}

async function collectClients(
  businessId: string,
  member: BusinessMemberRecord,
): Promise<Map<string, AggregatedClient>> {
  const bookings = await collectBookingsForBusiness(businessId)
  const notes = await visibleNotesForBusiness(businessId, member)

  const phoneToUserId = await resolveClientUserIdsByPhone(
    Array.from(
      new Set(
        bookings
          .filter((b) => !b.customerId)
          .map((b) => normalizeClientPhone(b.attendeePhone))
          .filter((p) => p.length >= 10),
      ),
    ),
  )

  const notesCountByCustomer = new Map<string, number>()
  const tagsByCustomer = new Map<string, Set<string>>()
  for (const n of notes) {
    notesCountByCustomer.set(n.customerId, (notesCountByCustomer.get(n.customerId) ?? 0) + 1)
    if (n.colorTag) {
      const set = tagsByCustomer.get(n.customerId) ?? new Set<string>()
      set.add(n.colorTag)
      tagsByCustomer.set(n.customerId, set)
    }
  }

  const clients = new Map<string, AggregatedClient>()

  for (const b of bookings) {
    const phone = normalizeClientPhone(b.attendeePhone)
    const customerId = b.customerId ?? phoneToUserId.get(phone) ?? null
    const key = buildClientKey(customerId, phone)

    let entry = clients.get(key)
    if (!entry) {
      entry = {
        summary: {
          key,
          customerId,
          name: b.customerName || b.attendeeName || maskPhone(phone),
          phone,
          bookingsCount: 0,
          lastBookingAt: null,
          totalPaidToman: 0,
          notesCount: 0,
          tags: [],
        },
        bookings: [],
      }
      clients.set(key, entry)
    }

    entry.summary.bookingsCount += 1
    if (!entry.summary.lastBookingAt || b.startTime.toISOString() > entry.summary.lastBookingAt) {
      entry.summary.lastBookingAt = b.startTime.toISOString()
    }
    if (b.paymentStatus === 'PAID' || b.paymentStatus === 'SETTLED_CASH') {
      entry.summary.totalPaidToman += b.netAmountToman
    }

    entry.bookings.push({
      id: b.id,
      serviceTitle: b.eventTitle,
      staffName: b.staffName,
      startTime: b.startTime,
      jalaliDateFa: b.jalaliDateFa,
      status: b.status,
      paymentMethod: b.paymentMethod,
      paymentStatus: b.paymentStatus,
      netAmountToman: b.netAmountToman,
    })
  }

  // Notes can exist for a client with no booking on this business (e.g. the
  // note was written first). Surface them so nothing becomes invisible.
  for (const n of notes) {
    if (clients.has(n.customerKey)) continue
    clients.set(n.customerKey, {
      summary: {
        key: n.customerKey,
        customerId: n.customerId,
        name: n.customerName,
        phone: n.customerKey.startsWith('p-') ? n.customerKey.slice(2) : '',
        bookingsCount: 0,
        lastBookingAt: null,
        totalPaidToman: 0,
        notesCount: 0,
        tags: [],
      },
      bookings: [],
    })
  }

  for (const [key, entry] of Array.from(clients.entries())) {
    const customerId = entry.summary.customerId
    entry.summary.notesCount = customerId ? notesCountByCustomer.get(customerId) ?? 0 : 0
    entry.summary.tags = customerId ? Array.from(tagsByCustomer.get(customerId) ?? []) : []
    entry.bookings.sort((a, b) => b.startTime.getTime() - a.startTime.getTime())
    clients.set(key, entry)
  }

  return clients
}

export async function listClientsForBusiness(params: {
  businessId: string
  userId: string
  search?: string
}): Promise<{ clients?: ClientSummary[]; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز به پرونده مشتریان.', status: 403 }
  }

  const clients = await collectClients(params.businessId, member)
  const search = params.search?.trim().toLowerCase()
  let list = Array.from(clients.values()).map((c) => c.summary)

  if (search) {
    list = list.filter(
      (c) => c.name.toLowerCase().includes(search) || c.phone.includes(search),
    )
  }

  list.sort((a, b) => {
    const aTime = a.lastBookingAt ?? ''
    const bTime = b.lastBookingAt ?? ''
    return bTime.localeCompare(aTime)
  })

  return { clients: list }
}

export async function getClientDossier(params: {
  businessId: string
  userId: string
  clientKey: string
}): Promise<{ dossier?: ClientDossier; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز به پرونده مشتری.', status: 403 }
  }

  const { customerId, phone } = parseClientKey(params.clientKey)
  const clients = await collectClients(params.businessId, member)

  let key = customerId ? `u-${customerId}` : `p-${phone}`
  if (!clients.has(key) && phone) {
    // Fall back to the same phone stored under a different key.
    for (const [candidateKey, entry] of Array.from(clients.entries())) {
      if (entry.summary.phone && entry.summary.phone === phone) {
        key = candidateKey
        break
      }
    }
  }

  const entry = clients.get(key)
  if (!entry) {
    return { error: 'مشتری یافت نشد.', status: 404 }
  }

  const notes = (await visibleNotesForBusiness(params.businessId, member)).filter(
    (n) => n.customerKey === key,
  )

  return {
    dossier: {
      client: entry.summary,
      bookings: entry.bookings,
      notes,
    },
  }
}

export async function listNotesForBusiness(params: {
  businessId: string
  userId: string
  clientKey?: string | null
  visibility?: NoteVisibilityValue | null
}): Promise<{ notes?: ClientNoteRecord[]; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز به یادداشت‌ها.', status: 403 }
  }

  let notes = await visibleNotesForBusiness(params.businessId, member)
  if (params.clientKey) {
    const { customerId, phone } = parseClientKey(params.clientKey)
    const keys = new Set<string>()
    if (customerId) keys.add(`u-${customerId}`)
    if (phone) {
      keys.add(`p-${phone}`)
      // A guest client may have been materialised into a User after the note
      // was written, so accept both key shapes for the same phone.
      if (await isDatabaseReady()) {
        const user = await prisma.user.findUnique({
          where: { phoneNumber: normalizeIranianPhone(phone) },
          select: { id: true },
        })
        if (user) keys.add(`u-${user.id}`)
      } else {
        const memUser = findUserByPhoneInMemory(normalizeIranianPhone(phone))
        if (memUser) keys.add(`u-${memUser.id}`)
      }
    }
    notes = notes.filter((n) => keys.has(n.customerKey))
  }
  if (params.visibility) {
    notes = notes.filter((n) => n.visibility === params.visibility)
  }
  return { notes }
}

export async function createClientNote(params: {
  businessId: string
  userId: string
  clientKey: string
  title: string
  content: string
  visibility?: NoteVisibilityValue
  bookingId?: string | null
  colorTag?: string | null
  checklist?: NoteChecklistItem[]
}): Promise<{ note?: ClientNoteRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز برای ثبت یادداشت.', status: 403 }
  }

  const title = params.title.trim()
  const content = params.content.trim()
  if (!title) {
    return { error: 'عنوان یادداشت الزامی است.', status: 400 }
  }
  if (!content) {
    return { error: 'متن یادداشت الزامی است.', status: 400 }
  }
  if (title.length > 160) {
    return { error: 'عنوان یادداشت بیش از حد بلند است.', status: 400 }
  }
  if (content.length > 8000) {
    return { error: 'متن یادداشت بیش از حد بلند است.', status: 400 }
  }

  const visibility = params.visibility ?? (member.role === 'OPERATOR' ? 'BUSINESS_STAFF' : 'AUTHOR_ONLY')
  if (visibility !== 'AUTHOR_ONLY' && visibility !== 'BUSINESS_STAFF') {
    return { error: 'سطح دسترسی یادداشت نامعتبر است.', status: 400 }
  }
  if (member.role === 'OPERATOR' && visibility === 'AUTHOR_ONLY') {
    return { error: 'اپراتور پذیرش فقط مجاز به ثبت یادداشت مشترک تیمی است.', status: 403 }
  }
  const colorTag = params.colorTag && COLOR_TAGS.has(params.colorTag) ? params.colorTag : null
  const checklist = (params.checklist ?? [])
    .map((item) => ({
      id: item.id || crypto.randomUUID(),
      text: item.text.trim(),
      done: item.done === true,
    }))
    .filter((item) => item.text.length > 0)
    .slice(0, 50)

  const { customerId, phone } = parseClientKey(params.clientKey)
  const resolvedPhone = normalizeClientPhone(phone)
  const canonicalPhone = resolvedPhone ? normalizeIranianPhone(resolvedPhone) : ''
  if (!customerId && resolvedPhone.length < 10) {
    return { error: 'شناسهٔ مشتری نامعتبر است.', status: 400 }
  }

  const now = new Date()

  if (!(await isDatabaseReady())) {
    const user = customerId
      ? findUserByIdInMemory(customerId)
      : findOrCreateUserByPhoneInMemory(canonicalPhone)
    if (!user) {
      return { error: 'مشتری یافت نشد.', status: 404 }
    }
    const key = buildClientKey(user.id, resolvedPhone)
    const record: ClientNoteMemoryRecord = {
      id: crypto.randomUUID(),
      businessId: params.businessId,
      authorMemberId: member.id,
      authorName: member.displayName,
      customerId: user.id,
      customerKey: key,
      customerName: user.name || resolvedPhone,
      bookingId: params.bookingId ?? null,
      visibility,
      title,
      content,
      checklist,
      colorTag,
      attachments: [],
      isArchived: false,
      canEdit: true,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }
    getNotesMemState().set(record.id, record)
    return { note: record }
  }

  let user = canonicalPhone
    ? await prisma.user.findUnique({ where: { phoneNumber: canonicalPhone } })
    : await prisma.user.findUnique({ where: { id: customerId as string } })

  let linkedBookingName: string | null = null
  if (params.bookingId) {
    const booking = await prisma.booking.findFirst({
      where: { id: params.bookingId, businessId: params.businessId },
      select: { id: true, attendeeName: true },
    })
    if (!booking) {
      return { error: 'نوبت انتخاب‌شده برای این کسب‌وکار معتبر نیست.', status: 400 }
    }
    linkedBookingName = booking.attendeeName
  }

  if (!user && canonicalPhone) {
    // Guest bookings carry a phone but no User row yet — materialise one so the
    // note can be linked to a durable customer identity.
    const latestBooking = await prisma.booking.findFirst({
      where: { businessId: params.businessId, attendeePhone: { in: [resolvedPhone, canonicalPhone] } },
      select: { attendeeName: true },
      orderBy: { startTime: 'desc' },
    })
    user = await prisma.user.upsert({
      where: { phoneNumber: canonicalPhone },
      create: {
        phoneNumber: canonicalPhone,
        name: linkedBookingName || latestBooking?.attendeeName || null,
        phoneVerified: false,
      },
      update: {},
    })
  }

  if (!user) {
    return { error: 'مشتری یافت نشد.', status: 404 }
  }

  const row = await prisma.clientNote.create({
    data: {
      businessId: params.businessId,
      authorMemberId: member.id,
      customerId: user.id,
      bookingId: params.bookingId ?? null,
      visibility,
      title,
      content,
      checklistJson: checklist.length > 0 ? checklist : undefined,
      colorTag,
      attachmentsJson: [],
    },
    include: {
      authorMember: { select: { displayName: true } },
      customer: { select: { name: true, phoneNumber: true } },
    },
  })

  return {
    note: {
      id: row.id,
      businessId: row.businessId,
      authorMemberId: row.authorMemberId,
      authorName: row.authorMember.displayName,
      customerId: row.customerId,
      customerKey: buildClientKey(row.customerId, row.customer.phoneNumber),
      customerName: row.customer.name || row.customer.phoneNumber,
      bookingId: row.bookingId,
      visibility: row.visibility as NoteVisibilityValue,
      title: row.title,
      content: row.content,
      checklist: parseChecklist(row.checklistJson),
      colorTag: row.colorTag,
      attachments: parseAttachments(row.attachmentsJson),
      isArchived: row.isArchived,
      canEdit: true,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function updateClientNote(params: {
  businessId: string
  userId: string
  noteId: string
  title?: string
  content?: string
  visibility?: NoteVisibilityValue
  colorTag?: string | null
  checklist?: NoteChecklistItem[]
  isArchived?: boolean
}): Promise<{ note?: ClientNoteRecord; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز.', status: 403 }
  }

  const data: Record<string, unknown> = {}
  if (params.title !== undefined) {
    const title = params.title.trim()
    if (!title || title.length > 160) {
      return { error: 'عنوان یادداشت نامعتبر است.', status: 400 }
    }
    data.title = title
  }
  if (params.content !== undefined) {
    const content = params.content.trim()
    if (!content || content.length > 8000) {
      return { error: 'متن یادداشت نامعتبر است.', status: 400 }
    }
    data.content = content
  }
  if (params.visibility !== undefined) {
    if (params.visibility !== 'AUTHOR_ONLY' && params.visibility !== 'BUSINESS_STAFF') {
      return { error: 'سطح دسترسی یادداشت نامعتبر است.', status: 400 }
    }
    data.visibility = params.visibility
  }
  if (params.colorTag !== undefined) {
    data.colorTag = params.colorTag && COLOR_TAGS.has(params.colorTag) ? params.colorTag : null
  }
  if (params.checklist !== undefined) {
    data.checklistJson = params.checklist
      .map((item) => ({
        id: item.id || crypto.randomUUID(),
        text: item.text.trim(),
        done: item.done === true,
      }))
      .filter((item) => item.text.length > 0)
      .slice(0, 50)
  }
  if (params.isArchived !== undefined) data.isArchived = params.isArchived
  data.updatedAt = new Date()

  if (!(await isDatabaseReady())) {
    const record = getNotesMemState().get(params.noteId)
    if (!record || record.businessId !== params.businessId || record.deletedAt) {
      return { error: 'یادداشت یافت نشد.', status: 404 }
    }
    if (!canEditNote(record, member)) {
      return { error: 'فقط نویسندهٔ یادداشت می‌تواند آن را ویرایش کند.', status: 403 }
    }
    Object.assign(record, data)
    record.canEdit = true
    return { note: record }
  }

  const existing = await prisma.clientNote.findFirst({
    where: { id: params.noteId, businessId: params.businessId, deletedAt: null },
    select: { id: true, visibility: true, authorMemberId: true },
  })
  if (!existing) {
    return { error: 'یادداشت یافت نشد.', status: 404 }
  }

  const existingVisibility = existing.visibility as NoteVisibilityValue
  if (
    !canEditNote(
      { visibility: existingVisibility, authorMemberId: existing.authorMemberId },
      member,
    )
  ) {
    return { error: 'فقط نویسندهٔ یادداشت می‌تواند آن را ویرایش کند.', status: 403 }
  }
  // Non-admins may not upgrade a private note to business-wide visibility.
  if (
    data.visibility === 'BUSINESS_STAFF' &&
    existing.authorMemberId !== member.id &&
    !ADMIN_ROLES.has(member.role)
  ) {
    return { error: 'دسترسی غیرمجاز.', status: 403 }
  }

  const row = await prisma.clientNote.update({
    where: { id: params.noteId },
    data: data as never,
    include: {
      authorMember: { select: { displayName: true } },
      customer: { select: { name: true, phoneNumber: true } },
    },
  })

  return {
    note: {
      id: row.id,
      businessId: row.businessId,
      authorMemberId: row.authorMemberId,
      authorName: row.authorMember.displayName,
      customerId: row.customerId,
      customerKey: buildClientKey(row.customerId, row.customer.phoneNumber),
      customerName: row.customer.name || row.customer.phoneNumber,
      bookingId: row.bookingId,
      visibility: row.visibility as NoteVisibilityValue,
      title: row.title,
      content: row.content,
      checklist: parseChecklist(row.checklistJson),
      colorTag: row.colorTag,
      attachments: parseAttachments(row.attachmentsJson),
      isArchived: row.isArchived,
      canEdit: canEditNote(
        { visibility: row.visibility as NoteVisibilityValue, authorMemberId: row.authorMemberId },
        member,
      ),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    },
  }
}

export async function deleteClientNote(params: {
  businessId: string
  userId: string
  noteId: string
}): Promise<{ success?: boolean; error?: string; status?: number }> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی غیرمجاز.', status: 403 }
  }

  if (!(await isDatabaseReady())) {
    const record = getNotesMemState().get(params.noteId)
    if (!record || record.businessId !== params.businessId || record.deletedAt) {
      return { error: 'یادداشت یافت نشد.', status: 404 }
    }
    if (!canEditNote(record, member)) {
      return { error: 'دسترسی غیرمجاز برای حذف یادداشت.', status: 403 }
    }
    record.deletedAt = new Date()
    return { success: true }
  }

  const existing = await prisma.clientNote.findFirst({
    where: { id: params.noteId, businessId: params.businessId, deletedAt: null },
    select: { id: true, visibility: true, authorMemberId: true },
  })
  if (!existing) {
    return { error: 'یادداشت یافت نشد.', status: 404 }
  }
  if (
    !canEditNote(
      {
        visibility: existing.visibility as NoteVisibilityValue,
        authorMemberId: existing.authorMemberId,
      },
      member,
    )
  ) {
    return { error: 'دسترسی غیرمجاز برای حذف یادداشت.', status: 403 }
  }

  // Soft delete keeps the audit trail (AGENTS.md financial/immutability spirit).
  await prisma.clientNote.update({
    where: { id: params.noteId },
    data: { deletedAt: new Date(), isArchived: true },
  })
  return { success: true }
}
