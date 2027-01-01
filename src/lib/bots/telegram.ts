// src/lib/bots/telegram.ts
// Telegram Bot + Mini App webhook processor (P4-1, hardened for C1/H1/H4).
// Supports discovery (/start, /start <slug>), conversational /book (rate-limited),
// one-time-code account linking (/link <code>), update_id deduplication, and
// branch-scoped atomic inline host approvals (approve:<bookingId> / reject:<bookingId>).
import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  findUserByIdInMemory,
  findUserByTelegramChatIdInMemory,
  updateUserInMemory,
} from '@/lib/auth/user-store'
import { strictBranchMatch } from '@/lib/auth/capabilities'
import { getBookingByIdAnyHost, updateBooking } from '@/lib/bookings/store'
import {
  getBusinessBySlug,
  requireBusinessRole,
  searchPublicBusinesses,
} from '@/lib/tenants/repository'
import { listServicesForHost } from '@/lib/event-types/repository'
import { sanitizeAuditMetadata } from '@/lib/audit/repository'
import type { BusinessAuditLogRecord } from '@/lib/audit/types'
import { dispatchDomainEvent, eventDispatcher } from '@/lib/events/dispatcher'
import { rateLimitAsync } from '@/lib/security/rate-limit'
import {
  consumeTelegramLinkCode,
  isWebhookEventProcessed,
  markWebhookEventProcessed,
  storeTelegramLinkCode,
} from './state'
import { createBotChannelBooking } from './channel-booking'
import { toPersianDigits } from '@/lib/jalali/adapter'

export interface TelegramUpdate {
  update_id?: number
  message?: {
    message_id?: number
    from?: {
      id: number | string
      first_name?: string
      last_name?: string
      username?: string
    }
    chat: { id: number | string; type?: string }
    text?: string
  }
  callback_query?: {
    id: string
    from: { id: number | string; first_name?: string }
    message?: { chat?: { id: number | string } }
    data?: string
  }
}

export interface TelegramActionReply {
  handled: boolean
  method: 'sendMessage' | 'answerCallbackQuery' | 'noop'
  chatId?: string
  text: string
  inlineKeyboard?: Array<Array<{ text: string; callback_data?: string; web_app?: { url: string } }>>
  bookingId?: string
}

const LINK_CODE_TTL_MS = 10 * 60 * 1000
const DEDUPE_TTL_MS = 60 * 60 * 1000

function hashLinkCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex')
}

/**
 * Issues a single-use, 10-minute linking code for an authenticated web user (C1).
 * Stores only the SHA-256 hash in PostgreSQL (VerificationToken) or memory fallback
 * and revokes any previous unconsumed code for that user.
 */
export async function issueTelegramLinkCode(userId: string): Promise<{
  linkCode: string
  expiresAt: Date
}> {
  const linkCode = crypto.randomBytes(6).toString('hex').toUpperCase()
  const expiresAt = await storeTelegramLinkCode(userId, hashLinkCode(linkCode), LINK_CODE_TTL_MS)
  return { linkCode, expiresAt }
}

async function resolveUserIdByTelegramChatId(chatId: string): Promise<{
  id: string
  name: string | null
  phoneNumber: string
} | null> {
  if (await isDatabaseReady()) {
    const user = await prisma.user.findFirst({
      where: { telegramChatId: chatId },
      select: { id: true, name: true, phoneNumber: true },
    })
    return user
  }
  const mem = findUserByTelegramChatIdInMemory(chatId)
  return mem ? { id: mem.id, name: mem.name, phoneNumber: mem.phoneNumber } : null
}

export async function linkTelegramChatWithCode(
  chatId: string,
  rawCode: string,
): Promise<{ ok: boolean; userName?: string | null; error?: string }> {
  const rl = await rateLimitAsync(`tg:link:${chatId}`, { windowMs: 10 * 60 * 1000, max: 10 })
  if (!rl.allowed) {
    return {
      ok: false,
      error: 'تعداد تلاش‌های اتصال بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
    }
  }

  const normalized = rawCode.trim().toUpperCase()
  if (!/^[A-F0-9]{12}$/.test(normalized)) {
    return {
      ok: false,
      error:
        'اتصال مستقیم با شماره تلفن غیرفعال است. لطفاً کد یک‌بارمصرف اتصال را از پنل کاربری دریافت کرده و دستور /link <کد> را ارسال کنید.',
    }
  }

  const hash = hashLinkCode(normalized)
  const linkedUserId = await consumeTelegramLinkCode(hash)
  if (!linkedUserId) {
    return { ok: false, error: 'کد اتصال نامعتبر یا منقضی شده است.' }
  }

  if (await isDatabaseReady()) {
    const [targetUser, chatOwner] = await Promise.all([
      prisma.user.findUnique({ where: { id: linkedUserId } }),
      prisma.user.findFirst({ where: { telegramChatId: chatId }, select: { id: true } }),
    ])
    if (!targetUser) {
      return { ok: false, error: 'حساب کاربری مرتبط با این کد یافت نشد.' }
    }
    if (chatOwner && chatOwner.id !== targetUser.id) {
      return { ok: false, error: 'این حساب تلگرام قبلاً به کاربر دیگری متصل شده است.' }
    }
    if (targetUser.telegramChatId && targetUser.telegramChatId !== chatId) {
      return {
        ok: false,
        error: 'این حساب کاربری قبلاً به تلگرام دیگری متصل شده است. ابتدا از پنل کاربری اتصال قبلی را قطع کنید.',
      }
    }
    await prisma.user.update({
      where: { id: targetUser.id },
      data: { telegramChatId: chatId },
    })
    return { ok: true, userName: targetUser.name }
  }

  const targetMem = findUserByIdInMemory(linkedUserId)
  if (!targetMem) {
    return { ok: false, error: 'حساب کاربری مرتبط با این کد یافت نشد.' }
  }
  const chatMem = findUserByTelegramChatIdInMemory(chatId)
  if (chatMem && chatMem.id !== targetMem.id) {
    return { ok: false, error: 'این حساب تلگرام قبلاً به کاربر دیگری متصل شده است.' }
  }
  if (targetMem.telegramChatId && targetMem.telegramChatId !== chatId) {
    return {
      ok: false,
      error: 'این حساب کاربری قبلاً به تلگرام دیگری متصل شده است. ابتدا از پنل کاربری اتصال قبلی را قطع کنید.',
    }
  }
  updateUserInMemory(targetMem.id, { telegramChatId: chatId })
  return { ok: true, userName: targetMem.name }
}

export async function dispatchTelegramReplyIfConfigured(
  reply: TelegramActionReply,
): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!botToken || !reply.chatId || reply.method !== 'sendMessage') return

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)

  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: reply.chatId,
        text: reply.text,
        ...(reply.inlineKeyboard
          ? { reply_markup: { inline_keyboard: reply.inlineKeyboard } }
          : {}),
      }),
      signal: controller.signal,
    })
  } catch {
    // Non-blocking outbound notification with 5s timeout
  } finally {
    clearTimeout(timer)
  }
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  appOrigin: string,
  options?: { ipAddress?: string | null },
): Promise<TelegramActionReply> {
  const updateKey = typeof update.update_id === 'number' ? String(update.update_id) : null
  if (updateKey && (await isWebhookEventProcessed('telegram', updateKey))) {
    return { handled: true, method: 'noop', text: '' }
  }

  const reply = await processTelegramUpdateInner(update, appOrigin, options?.ipAddress ?? null)

  // Mark processed ONLY after successful completion so failures allow Telegram retries
  if (updateKey) {
    await markWebhookEventProcessed('telegram', updateKey, DEDUPE_TTL_MS)
  }

  return reply
}

async function processTelegramUpdateInner(
  update: TelegramUpdate,
  appOrigin: string,
  ipAddress: string | null,
): Promise<TelegramActionReply> {

  // 1. Inline callback approval / rejection (branch-scoped RBAC + atomic transition)
  if (update.callback_query?.data) {
    const chatId = String(
      update.callback_query.message?.chat?.id ?? update.callback_query.from.id,
    )
    const data = update.callback_query.data.trim()
    const match = /^(approve|reject):([a-zA-Z0-9-]+)$/.exec(data)
    if (!match) {
      return {
        handled: true,
        method: 'answerCallbackQuery',
        chatId,
        text: 'دستور نامعتبر است.',
      }
    }

    const [, action, bookingId] = match
    const actor = await resolveUserIdByTelegramChatId(chatId)
    if (!actor) {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        text: 'حساب تلگرام شما به مدیر یا پرسنل کسب‌وکار متصل نیست. ابتدا از پنل کاربری کد اتصال را دریافت کرده و دستور /link <کد> را ارسال کنید.',
      }
    }

    const dbReady = await isDatabaseReady()
    let bookingBusinessId: string | null = null
    let bookingBranchId: string | null = null
    let bookingHostId: string | null = null
    let bookingStaffMemberId: string | null = null
    let currentStatus = ''
    let eventTitle = 'نوبت'
    let attendeeName = 'مشتری'

    if (dbReady) {
      const row = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { eventType: { select: { title: true, titleFa: true } } },
      })
      if (!row) {
        return { handled: true, method: 'sendMessage', chatId, text: 'نوبت یافت نشد.' }
      }
      bookingBusinessId = row.businessId
      bookingBranchId = row.branchId
      bookingHostId = row.userId
      bookingStaffMemberId = row.staffMemberId
      currentStatus = row.status
      eventTitle = row.eventType?.titleFa || row.eventType?.title || eventTitle
      attendeeName = row.attendeeName
    } else {
      const mem = getBookingByIdAnyHost(bookingId)
      if (!mem) {
        return { handled: true, method: 'sendMessage', chatId, text: 'نوبت یافت نشد.' }
      }
      bookingBusinessId = mem.businessId ?? null
      bookingBranchId = mem.branchId ?? null
      bookingHostId = mem.hostId
      bookingStaffMemberId = mem.staffMemberId ?? null
      currentStatus = mem.status
      eventTitle = mem.eventTitle
      attendeeName = mem.attendeeName
    }

    let actorRole: 'OWNER' | 'ADMIN' | 'BRANCH_MANAGER' | 'OPERATOR' | 'STAFF' = 'OWNER'
    if (bookingBusinessId) {
      const member = await requireBusinessRole(bookingBusinessId, actor.id)
      if (!member) {
        return {
          handled: true,
          method: 'sendMessage',
          chatId,
          text: 'شما مجوز تایید یا رد این نوبت را ندارید.',
        }
      }
      if (!strictBranchMatch(member, bookingBranchId)) {
        return {
          handled: true,
          method: 'sendMessage',
          chatId,
          text: 'این نوبت خارج از شعبهٔ تحت مدیریت شماست.',
        }
      }
      if (member.role === 'STAFF' && bookingStaffMemberId !== member.id) {
        return {
          handled: true,
          method: 'sendMessage',
          chatId,
          text: 'فقط متخصص مسئول این نوبت یا مدیر شعبه می‌تواند آن را تایید یا رد کند.',
        }
      }
      actorRole = member.role
    } else if (bookingHostId !== actor.id) {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        text: 'شما مجوز تایید یا رد این نوبت را ندارید.',
      }
    }

    const nextStatus = action === 'approve' ? 'confirmed' : 'rejected'
    const normalizedStatus = currentStatus.toUpperCase()
    if (currentStatus === nextStatus) {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        bookingId,
        text:
          action === 'approve'
            ? `نوبت «${eventTitle}» برای ${attendeeName} قبلاً تایید شده است.`
            : `درخواست نوبت «${eventTitle}» برای ${attendeeName} قبلاً رد شده است.`,
      }
    }
    if (normalizedStatus !== 'PENDING_APPROVAL') {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        bookingId,
        text: 'این نوبت در وضعیت انتظار تایید نیست و قابل تغییر با این دکمه نمی‌باشد.',
      }
    }

    const auditAction =
      action === 'approve' ? 'BOOKING_APPROVED_TELEGRAM' : 'BOOKING_REJECTED_TELEGRAM'
    const summaryFa =
      action === 'approve'
        ? `تایید نوبت «${eventTitle}» برای ${attendeeName} از طریق ربات تلگرام`
        : `رد درخواست نوبت «${eventTitle}» برای ${attendeeName} از طریق ربات تلگرام`

    if (dbReady) {
      const cleanMetadata = sanitizeAuditMetadata({
        businessId: bookingBusinessId,
        branchId: bookingBranchId,
        bookingId,
        sourceChannel: 'TELEGRAM',
      })
      const txResult = await prisma.$transaction(async (tx) => {
        const res = await tx.booking.updateMany({
          where: { id: bookingId, status: 'PENDING_APPROVAL' },
          data: { status: nextStatus },
        })
        if (res.count === 0) return { updated: false, auditRow: null }
        let auditRow: BusinessAuditLogRecord | null = null
        if (bookingBusinessId) {
          const created = await tx.businessAuditLog.create({
            data: {
              businessId: bookingBusinessId,
              branchId: bookingBranchId ?? null,
              actorUserId: actor.id,
              actorName: actor.name,
              actorPhone: actor.phoneNumber,
              actorRole,
              action: auditAction,
              entityType: 'BOOKING',
              entityId: bookingId,
              summaryFa,
              metadataJson: cleanMetadata as object | undefined,
              ipAddress,
            },
          })
          auditRow = {
            id: created.id,
            businessId: created.businessId,
            branchId: created.branchId,
            actorUserId: created.actorUserId,
            actorName: created.actorName,
            actorPhone: created.actorPhone,
            actorRole: created.actorRole,
            action: created.action,
            entityType: created.entityType,
            entityId: created.entityId,
            summaryFa: created.summaryFa,
            metadata: cleanMetadata,
            ipAddress: created.ipAddress,
            createdAt: created.createdAt,
          }
        }
        return { updated: true, auditRow }
      })
      if (!txResult.updated) {
        return {
          handled: true,
          method: 'sendMessage',
          chatId,
          bookingId,
          text: 'وضعیت این نوبت هم‌زمان تغییر کرده است.',
        }
      }
      if (txResult.auditRow) {
        await eventDispatcher.broadcast(txResult.auditRow)
      }
    } else {
      updateBooking(
        bookingId,
        bookingHostId || actor.id,
        { status: nextStatus },
        true,
      )
      if (bookingBusinessId) {
        await dispatchDomainEvent({
          businessId: bookingBusinessId,
          branchId: bookingBranchId ?? null,
          actorUserId: actor.id,
          actorName: actor.name,
          actorPhone: actor.phoneNumber,
          actorRole,
          action: auditAction,
          entityType: 'BOOKING',
          entityId: bookingId,
          summaryFa,
          metadata: {
            businessId: bookingBusinessId,
            branchId: bookingBranchId,
            bookingId,
            sourceChannel: 'TELEGRAM',
          },
          ipAddress,
        })
      }
    }

    return {
      handled: true,
      method: 'sendMessage',
      chatId,
      bookingId,
      text:
        action === 'approve'
          ? `نوبت «${eventTitle}» برای ${attendeeName} تایید و قطعی شد.`
          : `درخواست نوبت «${eventTitle}» برای ${attendeeName} رد شد.`,
    }
  }

  // 2. Text commands
  const msg = update.message
  if (!msg || !msg.text) {
    return { handled: false, method: 'noop', text: '' }
  }

  const chatId = String(msg.chat.id)
  const text = msg.text.trim()
  const senderName = [msg.from?.first_name, msg.from?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim()

  if (text.startsWith('/link')) {
    const rawCode = text.replace(/^\/link\s*/, '').trim()
    const linked = await linkTelegramChatWithCode(chatId, rawCode)
    return {
      handled: true,
      method: 'sendMessage',
      chatId,
      text: linked.ok
        ? `حساب شما (${linked.userName || 'کاربر'}) با موفقیت به تلگرام متصل شد.`
        : linked.error || 'خطا در اتصال حساب.',
    }
  }

  if (text.startsWith('/book')) {
    const rl = await rateLimitAsync(`tg:book:${chatId}`, { windowMs: 60 * 1000, max: 10 })
    if (!rl.allowed) {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        text: 'تعداد درخواست‌های رزرو شما بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
      }
    }

    // /book <slug> <YYYY-MM-DD> <HH:MM> <phone>
    const parts = text.split(/\s+/).filter(Boolean)
    if (parts.length < 5) {
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        text: 'فرمت صحیح دستور رزرو:\n/book barbershop-farsi 2027-02-06 10:00 09123456789',
      }
    }
    const [, slug, dateYmd, timeHm, phone] = parts
    const linkedActor = await resolveUserIdByTelegramChatId(chatId)
    const created = await createBotChannelBooking({
      slug,
      dateYmd,
      timeHm,
      attendeePhone: phone,
      attendeeName: linkedActor?.name || senderName || 'کاربر تلگرام',
      customerId: linkedActor?.id ?? null,
      sourceChannel: 'TELEGRAM',
    })

    if (!created.ok) {
      return { handled: true, method: 'sendMessage', chatId, text: created.error }
    }

    return {
      handled: true,
      method: 'sendMessage',
      chatId,
      bookingId: created.booking.id,
      text: `نوبت شما در «${created.businessName}» برای تاریخ ${toPersianDigits(
        created.jalaliDate,
      )} ساعت ${toPersianDigits(created.timeLabel)} ثبت شد (${
        created.booking.status === 'PENDING_APPROVAL' ? 'در انتظار تایید' : 'تاییدشده'
      }).`,
    }
  }

  // /start [slug]
  const startMatch = /^\/start(?:\s+([a-zA-Z0-9_-]+))?/.exec(text)
  const slugArg = startMatch?.[1]
  if (slugArg) {
    const exactBiz = await getBusinessBySlug(slugArg.toLowerCase())
    const businesses = exactBiz ? [] : await searchPublicBusinesses({ q: slugArg, limit: 5 })
    const exact =
      exactBiz ?? businesses.find((b) => b.slug === slugArg.toLowerCase()) ?? businesses[0]
    if (exact) {
      const ownerId = 'ownerId' in exact ? exact.ownerId : ''
      const svcs = await listServicesForHost(ownerId, exact.id)
      const listLines = svcs
        .filter((s) => s.isActive)
        .slice(0, 5)
        .map((s, idx) => `${idx + 1}. ${s.titleFa || s.title} (${s.duration} دقیقه)`)
        .join('\n')
      return {
        handled: true,
        method: 'sendMessage',
        chatId,
        text: `${exact.name}\n${listLines || 'خدمت فعال آماده رزرو است.'}\n\nبرای رزرو سریع در مینی‌اپ دکمه زیر را لمس کنید:`,
        inlineKeyboard: [
          [
            {
              text: `باز کردن مینی‌اپ رزرو ${exact.name}`,
              web_app: { url: `${appOrigin}/tg?slug=${encodeURIComponent(exact.slug)}` },
            },
          ],
        ],
      }
    }
  }

  const publicBusinesses = await searchPublicBusinesses({ limit: 4 })
  const lines = publicBusinesses
    .map((b, i) => `${i + 1}. ${b.name} (/${b.slug})`)
    .join('\n')

  return {
    handled: true,
    method: 'sendMessage',
    chatId,
    text: `به ربات زمان‌بندی time-table.ir خوش آمدید.\n\nکسب‌وکارهای فعال:\n${lines}\n\nدستور رزرو سریع:\n/book <slug> <YYYY-MM-DD> <HH:MM> <شماره همراه>`,
    inlineKeyboard: [
      [
        {
          text: 'ورود به مینی‌اپ رزرو نوبت',
          web_app: { url: `${appOrigin}/tg` },
        },
      ],
    ],
  }
}
