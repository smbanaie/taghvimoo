// src/lib/bots/telegram.ts
// Telegram Bot + Mini App webhook processor (P4-1).
// Supports discovery (/start, /start <slug>), conversational /book,
// chat-id account linking (/link <phone>), and inline host approvals
// (approve:<bookingId> / reject:<bookingId>) with strict RBAC + audit log.
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import {
  findUserByPhoneInMemory,
  findUserByTelegramChatIdInMemory,
  updateUserInMemory,
} from '@/lib/auth/user-store'
import { getBookingByIdAnyHost, updateBooking } from '@/lib/bookings/store'
import {
  getBusinessBySlug,
  requireBusinessRole,
  searchPublicBusinesses,
} from '@/lib/tenants/repository'
import { listServicesForHost } from '@/lib/event-types/repository'
import { dispatchDomainEvent } from '@/lib/events/dispatcher'
import { normalizeIranianPhone } from '@/lib/phone'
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

async function linkTelegramChatToPhone(
  chatId: string,
  rawPhone: string,
): Promise<{ ok: boolean; userName?: string | null; error?: string }> {
  const canonicalPhone = normalizeIranianPhone(rawPhone)
  if (!canonicalPhone) {
    return { ok: false, error: 'شماره همراه معتبر نیست. مثال: /link 09121112233' }
  }

  if (await isDatabaseReady()) {
    const existing = await prisma.user.findUnique({ where: { phoneNumber: canonicalPhone } })
    if (!existing) {
      return { ok: false, error: 'کاربری با این شماره در سامانه یافت نشد.' }
    }
    await prisma.user.update({
      where: { id: existing.id },
      data: { telegramChatId: chatId },
    })
    return { ok: true, userName: existing.name }
  }

  const mem = findUserByPhoneInMemory(canonicalPhone)
  if (!mem) {
    return { ok: false, error: 'کاربری با این شماره در سامانه یافت نشد.' }
  }
  updateUserInMemory(mem.id, { telegramChatId: chatId })
  return { ok: true, userName: mem.name }
}

export async function dispatchTelegramReplyIfConfigured(
  reply: TelegramActionReply,
): Promise<void> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim()
  if (!botToken || !reply.chatId || reply.method !== 'sendMessage') return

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
  }).catch(() => {
    // Non-blocking outbound notification
  })
}

export async function handleTelegramUpdate(
  update: TelegramUpdate,
  appOrigin: string,
): Promise<TelegramActionReply> {
  // 1. Inline callback approval / rejection (Host / Staff RBAC)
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
        text: 'حساب تلگرام شما به مدیر یا پرسنل کسب‌وکار متصل نیست. ابتدا دستور /link <شماره همراه> را ارسال کنید.',
      }
    }

    const dbReady = await isDatabaseReady()
    let bookingBusinessId: string | null = null
    let bookingHostId: string | null = null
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
      bookingHostId = row.userId
      eventTitle = row.eventType?.titleFa || row.eventType?.title || eventTitle
      attendeeName = row.attendeeName
    } else {
      const mem = getBookingByIdAnyHost(bookingId)
      if (!mem) {
        return { handled: true, method: 'sendMessage', chatId, text: 'نوبت یافت نشد.' }
      }
      bookingBusinessId = mem.businessId ?? null
      bookingHostId = mem.hostId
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
    if (dbReady) {
      await prisma.booking.update({
        where: { id: bookingId },
        data: { status: nextStatus },
      })
    } else {
      updateBooking(
        bookingId,
        bookingHostId || actor.id,
        { status: nextStatus },
        true,
      )
    }

    if (bookingBusinessId) {
      await dispatchDomainEvent({
        businessId: bookingBusinessId,
        actorUserId: actor.id,
        actorName: actor.name,
        actorPhone: actor.phoneNumber,
        actorRole,
        action: action === 'approve' ? 'BOOKING_APPROVED_TELEGRAM' : 'BOOKING_REJECTED_TELEGRAM',
        entityType: 'BOOKING',
        entityId: bookingId,
        summaryFa:
          action === 'approve'
            ? `تایید نوبت «${eventTitle}» برای ${attendeeName} از طریق ربات تلگرام`
            : `رد درخواست نوبت «${eventTitle}» برای ${attendeeName} از طریق ربات تلگرام`,
        metadata: { businessId: bookingBusinessId, bookingId, sourceChannel: 'TELEGRAM' },
      })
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
    const rawPhone = text.replace(/^\/link\s*/, '').trim()
    const linked = await linkTelegramChatToPhone(chatId, rawPhone)
    return {
      handled: true,
      method: 'sendMessage',
      chatId,
      text: linked.ok
        ? `حساب شما (${linked.userName || rawPhone}) با موفقیت به تلگرام متصل شد.`
        : linked.error || 'خطا در اتصال حساب.',
    }
  }

  if (text.startsWith('/book')) {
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
