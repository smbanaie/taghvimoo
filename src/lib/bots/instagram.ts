// src/lib/bots/instagram.ts
// Instagram DM Booking Bot & Bio Deep-Link Attribution (P4-2).
import { prisma } from '@/lib/prisma'
import { isDatabaseReady } from '@/lib/auth/session-helpers'
import { findUserByInstagramPsidInMemory } from '@/lib/auth/user-store'
import { searchPublicBusinesses, getBusinessBySlug } from '@/lib/tenants/repository'
import { listServicesForHost } from '@/lib/event-types/repository'
import { createBotChannelBooking } from './channel-booking'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { rateLimitAsync } from '@/lib/security/rate-limit'
import { isWebhookEventProcessed, markWebhookEventProcessed } from './state'

const DEDUPE_TTL_MS = 60 * 60 * 1000

export interface InstagramWebhookPayload {
  object?: string
  entry?: Array<{
    id?: string
    time?: number
    messaging?: Array<{
      sender?: { id?: string }
      recipient?: { id?: string }
      message?: { mid?: string; text?: string }
      postback?: { title?: string; payload?: string }
      referral?: { ref?: string; source?: string }
    }>
  }>
}

export interface InstagramReplyItem {
  recipientPsid: string
  text: string
  bookingId?: string
  sourceChannel: 'INSTAGRAM'
}

async function resolveInstagramUser(psid: string): Promise<{
  id: string
  name: string | null
} | null> {
  if (await isDatabaseReady()) {
    const user = await prisma.user.findFirst({
      where: { instagramPsid: psid },
      select: { id: true, name: true },
    })
    return user
  }
  const mem = findUserByInstagramPsidInMemory(psid)
  return mem ? { id: mem.id, name: mem.name } : null
}

export async function handleInstagramWebhook(
  payload: InstagramWebhookPayload,
  appOrigin: string,
): Promise<InstagramReplyItem[]> {
  const replies: InstagramReplyItem[] = []
  const entries = Array.isArray(payload.entry) ? payload.entry : []

  for (const entry of entries) {
    const events = Array.isArray(entry.messaging) ? entry.messaging : []
    for (const ev of events) {
      const psid = ev.sender?.id?.trim()
      if (!psid) continue

      const mid = ev.message?.mid?.trim()
      if (mid && (await isWebhookEventProcessed('instagram', mid))) {
        continue
      }

      const reply = await processSingleInstagramEvent(ev, psid, appOrigin)
      if (reply) replies.push(reply)

      // Mark processed ONLY after event processing finishes without throwing
      if (mid) {
        await markWebhookEventProcessed('instagram', mid, DEDUPE_TTL_MS)
      }
    }
  }

  return replies
}

async function processSingleInstagramEvent(
  ev: NonNullable<NonNullable<InstagramWebhookPayload['entry']>[number]['messaging']>[number],
  psid: string,
  appOrigin: string,
): Promise<InstagramReplyItem | null> {
  const linkedUser = await resolveInstagramUser(psid)

  // 1. Bio deep-link or postback payload (`slug:<slug>` or `BOOK:<slug>`)
  const refSlug = ev.referral?.ref?.trim() || ev.postback?.payload?.trim()
  if (refSlug) {
    const slug = refSlug.replace(/^(slug:|BOOK:)/i, '').trim()
    const biz = await getBusinessBySlug(slug)
    if (biz && biz.status === 'ACTIVE') {
      const svcs = await listServicesForHost(biz.ownerId, biz.id)
      const svcList = svcs
        .filter((s) => s.isActive)
        .slice(0, 4)
        .map((s) => `• ${s.titleFa || s.title}`)
        .join('\n')
      return {
        recipientPsid: psid,
        sourceChannel: 'INSTAGRAM',
        text: `خوش آمدید به صفحهٔ رسمی «${biz.name}».\n${svcList}\n\nبرای رزرو در دایرکت بنویسید:\nرزرو ${biz.slug} 2027-02-06 10:00 09123456789\nیا از لینک مستقیم رزرو کنید:\n${appOrigin}/${biz.slug}?source=instagram`,
      }
    }
  }

  const rawText = ev.message?.text?.trim() || ''
  if (!rawText) return null

  // 2. Conversational booking command: `رزرو <slug> <YYYY-MM-DD> <HH:MM> <phone>` or `/book ...`
  if (rawText.startsWith('رزرو ') || rawText.startsWith('/book ')) {
    const rl = await rateLimitAsync(`ig:book:${psid}`, { windowMs: 60 * 1000, max: 10 })
    if (!rl.allowed) {
      return {
        recipientPsid: psid,
        sourceChannel: 'INSTAGRAM',
        text: 'تعداد درخواست‌های رزرو شما بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
      }
    }

    const parts = rawText.split(/\s+/).filter(Boolean)
    if (parts.length < 5) {
      return {
        recipientPsid: psid,
        sourceChannel: 'INSTAGRAM',
        text: 'برای رزرو نوبت، پیام را به این شکل ارسال کنید:\nرزرو barbershop-farsi 2027-02-06 10:00 09123456789',
      }
    }

    const [, slug, dateYmd, timeHm, phone] = parts
    const created = await createBotChannelBooking({
      slug,
      dateYmd,
      timeHm,
      attendeePhone: phone,
      attendeeName: linkedUser?.name || 'مشتری اینستاگرام',
      customerId: linkedUser?.id ?? null,
      sourceChannel: 'INSTAGRAM',
    })

    if (!created.ok) {
      return {
        recipientPsid: psid,
        sourceChannel: 'INSTAGRAM',
        text: created.error,
      }
    }

    return {
      recipientPsid: psid,
      sourceChannel: 'INSTAGRAM',
      bookingId: created.booking.id,
      text: `نوبت شما در «${created.businessName}» برای تاریخ ${toPersianDigits(
        created.jalaliDate,
      )} ساعت ${toPersianDigits(created.timeLabel)} ثبت شد (کانال اینستاگرام).`,
    }
  }

  // 3. Discovery / help command
  const publicBusinesses = await searchPublicBusinesses({ limit: 4 })
  const summary = publicBusinesses
    .map((b) => `• ${b.name}: ${appOrigin}/${b.slug}`)
    .join('\n')

  return {
    recipientPsid: psid,
    sourceChannel: 'INSTAGRAM',
    text: `سلام! به دستیار رزرو دایرکت اینستاگرام time-table.ir خوش آمدید.\n\nکسب‌وکارهای فعال:\n${summary}\n\nبرای رزرو سریع بنویسید:\nرزرو <slug> <YYYY-MM-DD> <HH:MM> <شماره همراه>`,
  }
}

