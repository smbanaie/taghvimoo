// src/lib/notifications/service.ts
// Booking notification service using the SMS provider adapter.
// Sends confirmation, reminder, cancellation, and rescheduling messages.
// Gracefully degrades when no SMS provider is configured.
import { normalizeDigits } from '@/lib/jalali/adapter';

export interface NotificationResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
}

async function getAdapter() {
  const { getSmsAdapter } = await import('@/lib/sms/service');
  return getSmsAdapter();
}

async function sendSms(phone: string, message: string): Promise<NotificationResult> {
  const normalized = phone.replace(/^0/, '+98 ').replace(/\s/g, '');
  try {
    const adapter = await getAdapter();
    return adapter.sendMessage({
      phoneNumber: normalized,
      template: 'booking',
      variables: { message },
    });
  } catch (err) {
    console.warn('SMS provider not configured:', err);
    return { ok: false, error: 'SMS provider not configured' };
  }
}

/** Send booking confirmation SMS to the attendee. */
export async function sendBookingConfirmation({
  phone,
  eventTitle,
  jalaliDate,
  startTime,
  attendeeName,
}: {
  phone: string;
  eventTitle: string;
  jalaliDate: string;
  startTime: string;
  attendeeName: string;
}): Promise<NotificationResult> {
  const message = `سلام ${attendeeName} عزیز، رزرو شما برای «${eventTitle}» در تاریخ ${jalaliDate} ساعت ${startTime} با موفقیت تایید شد.(time-table.ir)`;
  return sendSms(phone, message);
}

/** Send booking cancellation SMS to the attendee. */
export async function sendBookingCancellation({
  phone,
  eventTitle,
  jalaliDate,
  startTime,
  attendeeName,
}: {
  phone: string;
  eventTitle: string;
  jalaliDate: string;
  startTime: string;
  attendeeName: string;
}): Promise<NotificationResult> {
  const message = `سلام ${attendeeName} عزیز، رزرو شما برای «${eventTitle}» در تاریخ ${jalaliDate} ساعت ${startTime} لغو شد.(time-table.ir)`;
  return sendSms(phone, message);
}

/** Send booking reschedule SMS to the attendee. */
export async function sendBookingReschedule({
  phone,
  eventTitle,
  oldJalaliDate,
  oldStartTime,
  newJalaliDate,
  newStartTime,
  attendeeName,
}: {
  phone: string;
  eventTitle: string;
  oldJalaliDate: string;
  oldStartTime: string;
  newJalaliDate: string;
  newStartTime: string;
  attendeeName: string;
}): Promise<NotificationResult> {
  const message = `سلام ${attendeeName} عزیز، زمان رزرو شما برای «${eventTitle}» از ${oldJalaliDate} ساعت ${oldStartTime} به ${newJalaliDate} ساعت ${newStartTime} تغییر یافت.(time-table.ir)`;
  return sendSms(phone, message);
}

/** Send booking reminder SMS to the attendee. */
export async function sendBookingReminder({
  phone,
  eventTitle,
  jalaliDate,
  startTime,
  attendeeName,
  minutesBefore,
}: {
  phone: string;
  eventTitle: string;
  jalaliDate: string;
  startTime: string;
  attendeeName: string;
  minutesBefore: number;
}): Promise<NotificationResult> {
  const message = `سلام ${attendeeName} عزیز، یادآوری: رزرو شما برای «${eventTitle}» فردا تاریخ ${jalaliDate} ساعت ${startTime} است.(${minutesBefore} دقیقه قبل)(time-table.ir)`;
  return sendSms(phone, message);
}
