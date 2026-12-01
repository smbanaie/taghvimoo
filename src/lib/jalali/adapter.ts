// Jalali (Persian) presentation layer.
// Scheduling calculations and database storage stay Gregorian/ISO.
// This module is used ONLY for display and user input.
import {
  toJalaali,
  toGregorian,
  jalaaliMonthLength,
  isValidJalaaliDate,
} from 'jalaali-js'

export interface JalaliDate {
  jy: number // Jalali year
  jm: number // Jalali month (1..12)
  jd: number // Jalali day (1..31)
}

export interface JalaliCalendarDay extends JalaliDate {
  date: Date
  isoDate: string
  weekday: number // 0 = Saturday .. 6 = Friday
  isFriday: boolean
}

/** Convert JS Date.getDay() (0=Sun..6=Sat) to Iranian weekday (0=Sat..6=Fri). */
export function getIranianWeekdayIndex(date: Date): number {
  return (date.getDay() + 1) % 7
}

/** Format a local Date as YYYY-MM-DD without UTC timezone drift. */
export function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Convert a Gregorian Date to a Jalali date in Asia/Tehran or local wall clock. */
export function toJalaliDisplay(date: Date): JalaliDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(date)
    .split('-')
    .map((n) => parseInt(n, 10))

  return toJalaali(parts[0], parts[1], parts[2])
}

/** Format a Jalali date as "jy/jm/jd". */
export function formatJalali(j: JalaliDate): string {
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`
}

/** Convert Jalali input back to a Gregorian Date (noon local to avoid DST midnight shifts). */
export function jalaliToGregorian(j: JalaliDate): Date {
  const g = toGregorian(j.jy, j.jm, j.jd)
  return new Date(g.gy, g.gm - 1, g.gd, 12, 0, 0, 0)
}

/** Parse a Jalali string ("1405/08/06" or "۱۴۰۵-۰۸-۰۶") into JalaliDate. */
export function parseJalaliInput(input: string): JalaliDate | null {
  const normalized = normalizeDigits(input).trim().replace(/-/g, '/')
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(normalized)
  if (!match) return null
  const jy = parseInt(match[1], 10)
  const jm = parseInt(match[2], 10)
  const jd = parseInt(match[3], 10)
  if (!isValidJalaaliDate(jy, jm, jd)) return null
  return { jy, jm, jd }
}

/** Generate Saturday-first calendar grid cells for a given Jalali year & month. */
export function getJalaliMonthGrid(
  jy: number,
  jm: number,
): { leadingEmpty: number; days: JalaliCalendarDay[] } {
  const monthLen = jalaaliMonthLength(jy, jm)
  const firstDayDate = jalaliToGregorian({ jy, jm, jd: 1 })
  const leadingEmpty = getIranianWeekdayIndex(firstDayDate)

  const days: JalaliCalendarDay[] = []
  for (let jd = 1; jd <= monthLen; jd++) {
    const date = jalaliToGregorian({ jy, jm, jd })
    const weekday = getIranianWeekdayIndex(date)
    days.push({
      jy,
      jm,
      jd,
      date,
      isoDate: formatIsoDateLocal(date),
      weekday,
      isFriday: weekday === 6,
    })
  }

  return { leadingEmpty, days }
}

/** Weekday labels in Persian. Iran starts the week on Saturday. */
export const PERSIAN_WEEKDAYS = [
  'شنبه', // 0
  'یکشنبه', // 1
  'دوشنبه', // 2
  'سه‌شنبه', // 3
  'چهارشنبه', // 4
  'پنج‌شنبه', // 5
  'جمعه', // 6
]

export const PERSIAN_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']

/** Month names in Persian (Jalali). */
export const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
]

/** Get the Jalali month name for a Jalali month number (1..12). */
export function jalaliMonthName(jm: number): string {
  return PERSIAN_MONTHS[jm - 1] ?? ''
}

/** Convert Latin digits to Persian digits. */
export function toPersianDigits(input: string): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
  return input.replace(/\d/g, (d) => persianDigits[parseInt(d, 10)])
}

/** Convert Persian digits to Latin digits. */
export function toLatinDigits(input: string): string {
  const latinDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
  return input.replace(/[۰-۹]/g, (d) => latinDigits.indexOf(d).toString())
}

/** Normalize a mixed digit string to Latin digits. */
export function normalizeDigits(input: string): string {
  return toLatinDigits(input)
}
