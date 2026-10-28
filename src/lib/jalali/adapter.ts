// Jalali (Persian) presentation layer.
// Scheduling calculations and database storage stay Gregorian/ISO.
// This module is used ONLY for display and user input.
import { toJalaali, toGregorian } from 'jalaali-js'

export interface JalaliDate {
  jy: number // Jalali year
  jm: number // Jalali month (1..12)
  jd: number // Jalali day (1..31)
}

/** Convert a Gregorian Date to a Jalali date for display. */
export function toJalaliDisplay(date: Date): JalaliDate {
  const g = {
    gy: date.getFullYear(),
    gm: date.getMonth() + 1,
    gd: date.getDate(),
  }
  return toJalaali(g.gy, g.gm, g.gd)
}

/** Format a Jalali date as a Persian string "jy/jm/jd". */
export function formatJalali(j: JalaliDate): string {
  return `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`
}

/** Convert Jalali input back to a Gregorian Date (start of day). */
export function jalaliToGregorian(j: JalaliDate): Date {
  const g = toGregorian(j.jy, j.jm, j.jd)
  return new Date(g.gy, g.gm - 1, g.gd)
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
