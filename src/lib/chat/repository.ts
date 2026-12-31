// src/lib/chat/repository.ts
// Phase P3-2 — In-App Chat & Unified Inbox.
//
// Security invariants (see AGENTS.md §2.4):
//  - A business thread is visible only to that business's active members.
//  - A customer thread is visible only to the customer who owns it.
//  - A user who is both (e.g. a business owner booking elsewhere) chooses the
//    viewer role explicitly; the default is staff when a membership exists.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { findUserByIdInMemory } from '@/lib/auth/user-store'
import { getBookingByIdAnyHost } from '@/lib/bookings/store'
import { formatJalali, toJalaliDisplay } from '@/lib/jalali/adapter'
import { isBranchScopedMember } from '@/lib/auth/capabilities'
import { getBusinessById, requireBusinessRole } from '@/lib/tenants/repository'
import { fa } from '@/lib/translations/fa'
import { getTenantMemState } from '@/lib/tenants/store'
import type { BusinessMemberRecord } from '@/lib/tenants/types'
import { getChatMemState } from './store'
import type { ChatMessageMemoryRecord, ChatThreadMemoryRecord } from './store'
import type {
  ChatBookingCard,
  ChatMessageRecord,
  ChatSenderTypeValue,
  ChatThreadDetail,
  ChatThreadSummary,
  ChatViewerRole,
} from './types'

export type ChatResult<T> =
  | { data: T }
  | { error: string; status: number }

const MAX_MESSAGE_LENGTH = 4000
const MAX_MESSAGES_PER_THREAD = 500

function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function displayJalali(date: Date, existing?: string | null): string {
  if (existing) return existing
  try {
    return formatJalali(toJalaliDisplay(date))
  } catch {
    return ''
  }
}

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone
  return `${phone.slice(0, 4)}***${phone.slice(-3)}`
}

function customerDisplayName(name: string | null | undefined, phone: string): string {
  return name?.trim() || phone || 'مشتری'
}

function lastMessageOf(
  messages: Array<{ body: string; senderType: string; createdAt: Date }>,
): ChatThreadSummary['lastMessage'] {
  const last = messages[0]
  if (!last) return null
  return {
    body: last.body,
    senderType: last.senderType as ChatSenderTypeValue,
    createdAt: last.createdAt,
  }
}

function bookingCardFromDb(booking: {
  id: string
  startTime: Date
  status: string
  jalaliDateFa: string | null
  eventType: { title: string; titleFa: string | null }
} | null): ChatBookingCard | null {
  if (!booking) return null
  return {
    id: booking.id,
    title: booking.eventType.titleFa || booking.eventType.title,
    startTime: booking.startTime,
    jalaliDate: displayJalali(booking.startTime, booking.jalaliDateFa),
    timeLabel: timeLabel(booking.startTime),
    status: booking.status,
  }
}

function bookingCardFromMemory(bookingId: string | null): ChatBookingCard | null {
  if (!bookingId) return null
  const booking = getBookingByIdAnyHost(bookingId)
  if (!booking) return null
  return {
    id: booking.id,
    title: booking.eventTitle,
    startTime: booking.startTime,
    jalaliDate: displayJalali(booking.startTime, booking.jalaliDateFa),
    timeLabel: timeLabel(booking.startTime),
    status: booking.status,
  }
}

function normalizeViewer(
  requested: ChatViewerRole | undefined,
  isStaff: boolean,
  isCustomer: boolean,
): ChatViewerRole | null {
  if (requested === 'STAFF') return isStaff ? 'STAFF' : null
  if (requested === 'CUSTOMER') return isCustomer ? 'CUSTOMER' : null
  if (isStaff) return 'STAFF'
  if (isCustomer) return 'CUSTOMER'
  return null
}

// ============================================================
// PostgreSQL
// ============================================================

const threadInclude = {
  business: { select: { id: true, name: true, ownerId: true } },
  customer: { select: { id: true, name: true, phoneNumber: true } },
  booking: {
    select: {
      id: true,
      branchId: true,
      startTime: true,
      status: true,
      jalaliDateFa: true,
      eventType: { select: { title: true, titleFa: true } },
    },
  },
  messages: {
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { body: true, senderType: true, createdAt: true },
  },
}

async function unreadCountsForThreads(
  threadIds: string[],
  senderType: ChatSenderTypeValue,
): Promise<Map<string, number>> {
  if (threadIds.length === 0) return new Map()
  const rows = await prisma.chatMessage.groupBy({
    by: ['threadId'],
    where: { threadId: { in: threadIds }, readAt: null, senderType },
    _count: { _all: true },
  })
  return new Map(rows.map((row) => [row.threadId, row._count._all]))
}

async function mapDbThread(
  thread: NonNullable<Awaited<ReturnType<typeof findDbThread>>>,
  unreadCount: number,
): Promise<ChatThreadSummary> {
  const customerPhone = thread.customer.phoneNumber || ''
  return {
    id: thread.id,
    businessId: thread.businessId,
    businessName: thread.business.name,
    customerId: thread.customerId,
    customerName: customerDisplayName(thread.customer.name, customerPhone),
    customerPhone: maskPhone(customerPhone),
    bookingId: thread.bookingId,
    booking: bookingCardFromDb(thread.booking),
    lastMessage: lastMessageOf(thread.messages),
    unreadCount,
    lastMessageAt: thread.lastMessageAt,
    createdAt: thread.createdAt,
  }
}

async function findDbThread(threadId: string) {
  return prisma.chatThread.findUnique({
    where: { id: threadId },
    include: threadInclude,
  })
}

async function dbSenderNames(
  businessId: string,
  messages: Array<{ senderUserId: string | null }>,
): Promise<Map<string, string>> {
  const userIds = Array.from(
    new Set(messages.map((m) => m.senderUserId).filter((id): id is string => !!id)),
  )
  if (userIds.length === 0) return new Map()
  const [members, users] = await Promise.all([
    prisma.businessMember.findMany({
      where: { businessId, userId: { in: userIds } },
      select: { userId: true, displayName: true },
    }),
    prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true, phoneNumber: true },
    }),
  ])
  const memberByUser = new Map(members.map((m) => [m.userId, m.displayName]))
  const userById = new Map(users.map((u) => [u.id, u]))
  const names = new Map<string, string>()
  for (const userId of userIds) {
    const memberName = memberByUser.get(userId)
    const user = userById.get(userId)
    names.set(
      userId,
      memberName || customerDisplayName(user?.name, user?.phoneNumber || '') || 'کاربر',
    )
  }
  return names
}

function mapDbMessage(
  message: {
    id: string
    threadId: string
    senderUserId: string | null
    senderType: string
    body: string
    attachmentsJson: unknown
    readAt: Date | null
    createdAt: Date
  },
  senderNames: Map<string, string>,
): ChatMessageRecord {
  return {
    id: message.id,
    threadId: message.threadId,
    senderUserId: message.senderUserId,
    senderName:
      (message.senderUserId && senderNames.get(message.senderUserId)) || 'کاربر',
    senderType: message.senderType as ChatSenderTypeValue,
    body: message.body,
    attachments: Array.isArray(message.attachmentsJson)
      ? message.attachmentsJson.filter((v): v is string => typeof v === 'string')
      : [],
    readAt: message.readAt,
    createdAt: message.createdAt,
  }
}

// ============================================================
// In-memory
// ============================================================

function memBusinessName(businessId: string): string {
  return getTenantMemState().businesses.get(businessId)?.name || 'کسب‌وکار'
}

function memMember(
  businessId: string,
  userId: string,
): BusinessMemberRecord | null {
  const state = getTenantMemState()
  const business = state.businesses.get(businessId)
  if (!business) return null
  const member = Array.from(state.members.values()).find(
    (m) => m.businessId === businessId && m.userId === userId && m.isActive,
  )
  if (member) return member
  if (business.ownerId === userId) {
    return {
      id: `owner-${businessId}`,
      businessId,
      branchId: null,
      userId,
      role: 'OWNER',
      displayName: findUserByIdInMemory(userId)?.name || 'مالک کسب‌وکار',
      specialtyTitle: '',
      bio: '',
      avatarUrl: null,
      isBookable: false,
      isActive: true,
      createdAt: business.createdAt,
    }
  }
  return null
}

function memSenderName(thread: ChatThreadMemoryRecord, message: ChatMessageMemoryRecord): string {
  if (!message.senderUserId) return 'سیستم'
  if (message.senderType === 'STAFF') {
    const member = memMember(thread.businessId, message.senderUserId)
    if (member) return member.displayName
  }
  const user = findUserByIdInMemory(message.senderUserId)
  return customerDisplayName(user?.name, user?.phoneNumber || '')
}

function mapMemThread(thread: ChatThreadMemoryRecord): ChatThreadSummary {
  const messages = Array.from(getChatMemState().messages.values())
    .filter((m) => m.threadId === thread.id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  const customer = findUserByIdInMemory(thread.customerId)
  const customerPhone = customer?.phoneNumber || ''
  return {
    id: thread.id,
    businessId: thread.businessId,
    businessName: memBusinessName(thread.businessId),
    customerId: thread.customerId,
    customerName: customerDisplayName(customer?.name, customerPhone),
    customerPhone: maskPhone(customerPhone),
    bookingId: thread.bookingId,
    booking: bookingCardFromMemory(thread.bookingId),
    lastMessage: lastMessageOf(messages),
    unreadCount: messages.filter((m) => m.readAt === null && m.senderType === 'CUSTOMER')
      .length,
    lastMessageAt: thread.lastMessageAt,
    createdAt: thread.createdAt,
  }
}

// ============================================================
// Public API
// ============================================================

export async function listThreadsForBusiness(params: {
  businessId: string
  userId: string
  search?: string
}): Promise<ChatResult<ChatThreadSummary[]>> {
  const member = await requireBusinessRole(params.businessId, params.userId)
  if (!member) {
    return { error: 'دسترسی به صندوق پیام این کسب‌وکار مجاز نیست.', status: 403 }
  }

  const search = params.search?.trim().toLowerCase() || ''
  const scopedBranchId = isBranchScopedMember(member) ? member.branchId : null

  if (!(await isDatabaseReady())) {
    const threads = Array.from(getChatMemState().threads.values())
      .filter((t) => {
        if (t.businessId !== params.businessId) return false
        if (scopedBranchId && t.bookingId) {
          const booking = getBookingByIdAnyHost(t.bookingId)
          if (booking?.branchId && booking.branchId !== scopedBranchId) return false
        }
        return true
      })
      .map(mapMemThread)
      .filter(
        (t) =>
          !search ||
          t.customerName.toLowerCase().includes(search) ||
          t.customerPhone.includes(search),
      )
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    return { data: threads }
  }

  const rows = await prisma.chatThread.findMany({
    where: {
      businessId: params.businessId,
      ...(scopedBranchId
        ? {
            OR: [
              { bookingId: null },
              { booking: { branchId: scopedBranchId } },
              { booking: { branchId: null } },
            ],
          }
        : {}),
      ...(search
        ? {
            customer: {
              OR: [
                { name: { contains: search, mode: 'insensitive' as const } },
                { phoneNumber: { contains: search } },
              ],
            },
          }
        : {}),
    },
    include: threadInclude,
    orderBy: { lastMessageAt: 'desc' },
    take: 100,
  })
  const unread = await unreadCountsForThreads(
    rows.map((r) => r.id),
    'CUSTOMER',
  )
  return {
    data: await Promise.all(rows.map((row) => mapDbThread(row, unread.get(row.id) ?? 0))),
  }
}

export async function listThreadsForCustomer(params: {
  userId: string
}): Promise<ChatResult<ChatThreadSummary[]>> {
  if (!(await isDatabaseReady())) {
    const threads = Array.from(getChatMemState().threads.values())
      .filter((t) => t.customerId === params.userId)
      .map((t) => {
        const summary = mapMemThread(t)
        const messages = Array.from(getChatMemState().messages.values()).filter(
          (m) => m.threadId === t.id && m.readAt === null && m.senderType === 'STAFF',
        )
        return { ...summary, unreadCount: messages.length }
      })
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())
    return { data: threads }
  }

  const rows = await prisma.chatThread.findMany({
    where: { customerId: params.userId },
    include: threadInclude,
    orderBy: { lastMessageAt: 'desc' },
    take: 100,
  })
  const unread = await unreadCountsForThreads(
    rows.map((r) => r.id),
    'STAFF',
  )
  return {
    data: await Promise.all(rows.map((row) => mapDbThread(row, unread.get(row.id) ?? 0))),
  }
}

export async function getThreadDetail(params: {
  threadId: string
  userId: string
  as?: ChatViewerRole
  markRead?: boolean
}): Promise<ChatResult<ChatThreadDetail>> {
  if (!(await isDatabaseReady())) {
    const thread = getChatMemState().threads.get(params.threadId)
    if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }
    const member = memMember(thread.businessId, params.userId)
    const viewer = normalizeViewer(params.as, !!member, thread.customerId === params.userId)
    if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
    if (viewer === 'STAFF' && member && isBranchScopedMember(member) && thread.bookingId) {
      const booking = getBookingByIdAnyHost(thread.bookingId)
      if (booking?.branchId && booking.branchId !== member.branchId) {
        return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
      }
    }

    const opposite: ChatSenderTypeValue = viewer === 'STAFF' ? 'CUSTOMER' : 'STAFF'
    const messages = Array.from(getChatMemState().messages.values())
      .filter((m) => m.threadId === thread.id)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(-MAX_MESSAGES_PER_THREAD)

    if (params.markRead !== false) {
      for (const message of messages) {
        if (message.senderType === opposite && !message.readAt) {
          message.readAt = new Date()
        }
      }
    }

    return {
      data: {
        thread: mapMemThread(thread),
        messages: messages.map((m) => ({
          id: m.id,
          threadId: m.threadId,
          senderUserId: m.senderUserId,
          senderName: memSenderName(thread, m),
          senderType: m.senderType,
          body: m.body,
          attachments: m.attachments,
          readAt: m.readAt,
          createdAt: m.createdAt,
        })),
        viewer,
      },
    }
  }

  const thread = await findDbThread(params.threadId)
  if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }

  const member = await requireBusinessRole(thread.businessId, params.userId)
  const viewer = normalizeViewer(
    params.as,
    !!member,
    thread.customerId === params.userId,
  )
  if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
  if (
    viewer === 'STAFF' &&
    member &&
    isBranchScopedMember(member) &&
    thread.booking?.branchId &&
    thread.booking.branchId !== member.branchId
  ) {
    return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
  }

  const opposite: ChatSenderTypeValue = viewer === 'STAFF' ? 'CUSTOMER' : 'STAFF'
  if (params.markRead !== false) {
    await prisma.chatMessage.updateMany({
      where: { threadId: thread.id, senderType: opposite, readAt: null },
      data: { readAt: new Date() },
    })
  }

  const messages = await prisma.chatMessage.findMany({
    where: { threadId: thread.id },
    orderBy: { createdAt: 'asc' },
    take: MAX_MESSAGES_PER_THREAD,
    include: { senderUser: { select: { name: true, phoneNumber: true } } },
  })
  const senderNames = await dbSenderNames(thread.businessId, messages)
  const unread = await unreadCountsForThreads([thread.id], opposite)

  return {
    data: {
      thread: await mapDbThread(thread, unread.get(thread.id) ?? 0),
      messages: messages.map((m) => mapDbMessage(m, senderNames)),
      viewer,
    },
  }
}

export async function sendChatMessage(params: {
  threadId: string
  userId: string
  body: string
  attachments?: string[]
  as?: ChatViewerRole
}): Promise<ChatResult<ChatMessageRecord>> {
  const body = params.body.trim()
  if (!body) return { error: 'متن پیام خالی است.', status: 400 }
  if (body.length > MAX_MESSAGE_LENGTH) {
    return { error: 'متن پیام بیش از حد طولانی است.', status: 400 }
  }
  const attachments = (params.attachments ?? []).slice(0, 10)

  if (!(await isDatabaseReady())) {
    const thread = getChatMemState().threads.get(params.threadId)
    if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }
    const member = memMember(thread.businessId, params.userId)
    const viewer = normalizeViewer(params.as, !!member, thread.customerId === params.userId)
    if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
    if (viewer === 'STAFF' && member && isBranchScopedMember(member) && thread.bookingId) {
      const booking = getBookingByIdAnyHost(thread.bookingId)
      if (booking?.branchId && booking.branchId !== member.branchId) {
        return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
      }
    }

    const message: ChatMessageMemoryRecord = {
      id: crypto.randomUUID(),
      threadId: thread.id,
      senderUserId: params.userId,
      senderType: viewer,
      body,
      attachments,
      readAt: null,
      createdAt: new Date(),
    }
    getChatMemState().messages.set(message.id, message)
    thread.lastMessageAt = message.createdAt
    return {
      data: {
        id: message.id,
        threadId: message.threadId,
        senderUserId: message.senderUserId,
        senderName: memSenderName(thread, message),
        senderType: message.senderType,
        body: message.body,
        attachments: message.attachments,
        readAt: message.readAt,
        createdAt: message.createdAt,
      },
    }
  }

  const thread = await findDbThread(params.threadId)
  if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }
  const member = await requireBusinessRole(thread.businessId, params.userId)
  const viewer = normalizeViewer(params.as, !!member, thread.customerId === params.userId)
  if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
  if (
    viewer === 'STAFF' &&
    member &&
    isBranchScopedMember(member) &&
    thread.booking?.branchId &&
    thread.booking.branchId !== member.branchId
  ) {
    return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
  }

  const created = await prisma.$transaction(async (tx) => {
    const message = await tx.chatMessage.create({
      data: {
        threadId: thread.id,
        senderUserId: params.userId,
        senderType: viewer,
        body,
        attachmentsJson: attachments,
      },
    })
    await tx.chatThread.update({
      where: { id: thread.id },
      data: { lastMessageAt: message.createdAt },
    })
    // Transactional outbox (AGENTS.md §2.6): never call push/SMS providers here.
    const recipientUserId =
      viewer === 'STAFF' ? thread.customerId : thread.businessId ? thread.business.ownerId : null
    if (recipientUserId) {
      await tx.notificationOutbox.create({
        data: {
          userId: recipientUserId,
          channel: 'IN_APP',
          eventType: 'CHAT_MESSAGE',
          payloadJson: {
            threadId: thread.id,
            messageId: message.id,
            preview: body.slice(0, 140),
          },
          idempotencyKey: `chat:${message.id}`,
        },
      })
    }
    return message
  })

  const senderNames = await dbSenderNames(thread.businessId, [created])

  // Materialise the notification-bell entry for the other party. The outbox row
  // above is the delivery record; this row is what the bell/inbox reads.
  const recipientUserId =
    viewer === 'STAFF' ? thread.customerId : thread.business?.ownerId ?? null
  if (recipientUserId) {
    await prisma.inAppNotification
      .create({
        data: {
          id: `ian_chat_${created.id}`,
          userId: recipientUserId,
          eventType: 'CHAT_MESSAGE',
          title: fa.notifications.eventLabels.CHAT_MESSAGE,
          body: `${senderNames.get(params.userId) ?? fa.notifications.messages.unknownSender}: ${body.slice(0, 140)}`,
          href: viewer === 'CUSTOMER' ? '/dashboard/inbox' : '/account/inbox',
        },
      })
      .catch(() => {
        // Duplicate id (retry) or a recipient without a bell — never fail the send.
      })
  }

  return { data: mapDbMessage(created, senderNames) }
}

export async function markThreadRead(params: {
  threadId: string
  userId: string
  as?: ChatViewerRole
}): Promise<ChatResult<{ read: true }>> {
  if (!(await isDatabaseReady())) {
    const thread = getChatMemState().threads.get(params.threadId)
    if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }
    const member = memMember(thread.businessId, params.userId)
    const viewer = normalizeViewer(params.as, !!member, thread.customerId === params.userId)
    if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
    if (viewer === 'STAFF' && member && isBranchScopedMember(member) && thread.bookingId) {
      const booking = getBookingByIdAnyHost(thread.bookingId)
      if (booking?.branchId && booking.branchId !== member.branchId) {
        return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
      }
    }
    const opposite: ChatSenderTypeValue = viewer === 'STAFF' ? 'CUSTOMER' : 'STAFF'
    const now = new Date()
    for (const message of Array.from(getChatMemState().messages.values())) {
      if (message.threadId === thread.id && message.senderType === opposite && !message.readAt) {
        message.readAt = now
      }
    }
    return { data: { read: true } }
  }

  const thread = await prisma.chatThread.findUnique({
    where: { id: params.threadId },
    select: {
      id: true,
      businessId: true,
      customerId: true,
      booking: { select: { branchId: true } },
    },
  })
  if (!thread) return { error: 'گفتگو یافت نشد.', status: 404 }
  const member = await requireBusinessRole(thread.businessId, params.userId)
  const viewer = normalizeViewer(params.as, !!member, thread.customerId === params.userId)
  if (!viewer) return { error: 'دسترسی به این گفتگو مجاز نیست.', status: 403 }
  if (
    viewer === 'STAFF' &&
    member &&
    isBranchScopedMember(member) &&
    thread.booking?.branchId &&
    thread.booking.branchId !== member.branchId
  ) {
    return { error: 'این گفتگو مربوط به شعبهٔ دیگری است.', status: 403 }
  }

  const opposite: ChatSenderTypeValue = viewer === 'STAFF' ? 'CUSTOMER' : 'STAFF'
  await prisma.chatMessage.updateMany({
    where: { threadId: thread.id, senderType: opposite, readAt: null },
    data: { readAt: new Date() },
  })
  return { data: { read: true } }
}

export async function startThreadForCustomer(params: {
  businessId: string
  userId: string
  bookingId?: string | null
  body?: string
}): Promise<ChatResult<ChatThreadDetail>> {
  const business = await getBusinessById(params.businessId)
  if (!business || business.status !== 'ACTIVE') {
    return { error: 'کسب‌وکار یافت نشد یا غیرفعال است.', status: 404 }
  }

  const bookingId = params.bookingId ?? null
  if (bookingId) {
    if (!(await isDatabaseReady())) {
      const booking = getBookingByIdAnyHost(bookingId)
      if (!booking || booking.businessId !== params.businessId) {
        return { error: 'نوبت انتخاب‌شده با این کسب‌وکار مطابقت ندارد.', status: 400 }
      }
    } else {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        select: { businessId: true },
      })
      if (!booking || booking.businessId !== params.businessId) {
        return { error: 'نوبت انتخاب‌شده با این کسب‌وکار مطابقت ندارد.', status: 400 }
      }
    }
  }

  if (!(await isDatabaseReady())) {
    const existing = Array.from(getChatMemState().threads.values()).find(
      (t) =>
        t.businessId === params.businessId &&
        t.customerId === params.userId &&
        t.bookingId === bookingId,
    )
    const thread =
      existing ??
      ({
        id: crypto.randomUUID(),
        businessId: params.businessId,
        customerId: params.userId,
        bookingId,
        lastMessageAt: new Date(),
        createdAt: new Date(),
      } satisfies ChatThreadMemoryRecord)
    if (!existing) getChatMemState().threads.set(thread.id, thread)

    if (params.body?.trim()) {
      const sent = await sendChatMessage({
        threadId: thread.id,
        userId: params.userId,
        body: params.body,
        as: 'CUSTOMER',
      })
      if ('error' in sent) return sent
    }
    return getThreadDetail({ threadId: thread.id, userId: params.userId, as: 'CUSTOMER' })
  }

  const existing = await prisma.chatThread.findFirst({
    where: {
      businessId: params.businessId,
      customerId: params.userId,
      bookingId,
    },
    select: { id: true },
  })
  let thread = existing
  if (!thread) {
    try {
      thread = await prisma.chatThread.create({
        data: {
          businessId: params.businessId,
          customerId: params.userId,
          bookingId,
        },
        select: { id: true },
      })
    } catch (err) {
      // A concurrent request may have created the same thread first; reuse it.
      const retry = await prisma.chatThread.findFirst({
        where: {
          businessId: params.businessId,
          customerId: params.userId,
          bookingId,
        },
        select: { id: true },
      })
      if (!retry) throw err
      thread = retry
    }
  }

  if (params.body?.trim()) {
    const sent = await sendChatMessage({
      threadId: thread.id,
      userId: params.userId,
      body: params.body,
      as: 'CUSTOMER',
    })
    if ('error' in sent) return sent
  }

  return getThreadDetail({ threadId: thread.id, userId: params.userId, as: 'CUSTOMER' })
}
