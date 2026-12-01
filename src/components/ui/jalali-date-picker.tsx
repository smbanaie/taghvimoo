'use client'

import * as React from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  formatJalali,
  getJalaliMonthGrid,
  jalaliToGregorian,
  parseJalaliInput,
  PERSIAN_MONTHS,
  PERSIAN_WEEKDAYS_SHORT,
  toJalaliDisplay,
  toPersianDigits,
  type JalaliDate,
} from '@/lib/jalali/adapter'
import { cn } from '@/lib/utils'

interface JalaliDatePickerProps {
  value?: Date | null
  onChange?: (date: Date) => void
  minDate?: Date
  className?: string
  'data-testid'?: string
}

function sameJalaliDay(a: JalaliDate | null, b: JalaliDate | null): boolean {
  if (!a || !b) return false
  return a.jy === b.jy && a.jm === b.jm && a.jd === b.jd
}

export function JalaliDatePicker({
  value,
  onChange,
  minDate,
  className,
  'data-testid': dataTestId,
}: JalaliDatePickerProps) {
  const todayJalali = React.useMemo(() => toJalaliDisplay(new Date()), [])
  const initialSelected = React.useMemo(
    () => (value ? toJalaliDisplay(value) : null),
    [value],
  )

  const [selected, setSelected] = React.useState<JalaliDate | null>(initialSelected)
  const [viewYear, setViewYear] = React.useState<number>(
    initialSelected?.jy ?? todayJalali.jy,
  )
  const [viewMonth, setViewMonth] = React.useState<number>(
    initialSelected?.jm ?? todayJalali.jm,
  )
  const [quickInput, setQuickInput] = React.useState<string>(
    initialSelected ? formatJalali(initialSelected) : '',
  )

  React.useEffect(() => {
    if (value) {
      const next = toJalaliDisplay(value)
      setSelected(next)
      setViewYear(next.jy)
      setViewMonth(next.jm)
      setQuickInput(formatJalali(next))
    }
  }, [value])

  const grid = React.useMemo(
    () => getJalaliMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  )

  const selectJalali = (j: JalaliDate) => {
    setSelected(j)
    setViewYear(j.jy)
    setViewMonth(j.jm)
    setQuickInput(formatJalali(j))
    onChange?.(jalaliToGregorian(j))
  }

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1)
      setViewMonth(12)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1)
      setViewMonth(1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const handleQuickInputChange = (raw: string) => {
    setQuickInput(raw)

    // ISO `YYYY-MM-DD` input first: without this, `2026-10-28` would be parsed
    // as a Jalali date (year 2026) and silently produce the wrong day.
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
    if (isoMatch) {
      const d = new Date(
        parseInt(isoMatch[1], 10),
        parseInt(isoMatch[2], 10) - 1,
        parseInt(isoMatch[3], 10),
        12,
        0,
        0,
      )
      if (!isNaN(d.getTime())) {
        const j = toJalaliDisplay(d)
        setSelected(j)
        setViewYear(j.jy)
        setViewMonth(j.jm)
        onChange?.(d)
        return
      }
    }

    // Otherwise support Jalali format (1405/08/06).
    const parsedJalali = parseJalaliInput(raw)
    // Guard against Gregorian-looking years being treated as Jalali.
    if (parsedJalali && parsedJalali.jy >= 1200 && parsedJalali.jy <= 1600) {
      selectJalali(parsedJalali)
    }
  }

  const minDayStart = minDate
    ? new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate(), 0, 0, 0).getTime()
    : null

  return (
    <div
      className={cn('flex flex-col gap-3', className)}
      data-testid={dataTestId ?? 'jalali-date-picker'}
    >
      {/* Selected date summary */}
      <div
        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
        data-testid="jalali-date-display"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-primary shadow-sm">
            <CalendarDays className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">تاریخ انتخاب‌شده</p>
            <p
              className={
                selected
                  ? 'truncate text-sm font-semibold text-slate-900'
                  : 'truncate text-sm font-medium text-slate-400'
              }
            >
              {selected
                ? `${PERSIAN_MONTHS[selected.jm - 1]} ${formatJalali(selected)} (${toPersianDigits(formatJalali(selected))})`
                : 'هنوز تاریخی انتخاب نشده است'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => selectJalali(todayJalali)}
          data-testid="jalali-today-btn"
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-primary/40 hover:text-primary"
        >
          امروز
        </button>
      </div>

      {/* Interactive Jalali Month Calendar Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="ماه قبل"
            data-testid="jalali-prev-month"
            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50"
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>

          <div
            className="text-sm font-bold text-slate-900"
            data-testid="jalali-month-header"
          >
            {PERSIAN_MONTHS[viewMonth - 1]} {toPersianDigits(String(viewYear))}
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="ماه بعد"
            data-testid="jalali-next-month"
            className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {/* Saturday-first weekday headers */}
        <div className="mb-2 grid grid-cols-7 gap-1 text-center">
          {PERSIAN_WEEKDAYS_SHORT.map((wd, idx) => (
            <span
              key={wd}
              className={cn(
                'py-1 text-xs font-semibold',
                idx === 6 ? 'text-red-500' : 'text-slate-500',
              )}
            >
              {wd}
            </span>
          ))}
        </div>

        {/* Calendar day buttons */}
        <div className="grid grid-cols-7 gap-1" data-testid="jalali-calendar-grid">
          {Array.from({ length: grid.leadingEmpty }).map((_, i) => (
            <div key={`empty-${i}`} aria-hidden />
          ))}
          {grid.days.map((day) => {
            const isSelected = sameJalaliDay(selected, day)
            const isToday = sameJalaliDay(todayJalali, day)
            const dayStart = new Date(
              day.date.getFullYear(),
              day.date.getMonth(),
              day.date.getDate(),
              0,
              0,
              0,
            ).getTime()
            const disabled = minDayStart !== null && dayStart < minDayStart

            return (
              <button
                key={formatJalali(day)}
                type="button"
                disabled={disabled}
                onClick={() => selectJalali(day)}
                data-testid={`jalali-day-${formatJalali(day)}`}
                aria-pressed={isSelected}
                className={cn(
                  'grid h-9 w-full place-items-center rounded-xl text-xs font-medium transition',
                  disabled && 'cursor-not-allowed opacity-35',
                  isSelected
                    ? 'bg-primary font-bold text-white shadow-sm'
                    : isToday
                      ? 'border border-primary/40 bg-primary/5 font-bold text-primary hover:bg-primary/10'
                      : day.isFriday
                        ? 'text-red-600 hover:bg-red-50'
                        : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                {toPersianDigits(String(day.jd))}
              </button>
            )
          })}
        </div>
      </div>

      {/* Optional direct Jalali entry for keyboard / quick navigation */}
      <div>
        <label className="field-label text-xs text-slate-500" htmlFor="jalali-date-input">
          ورود مستقیم تاریخ شمسی (مثال: ۱۴۰۵/۰۸/۰۶)
        </label>
        <input
          id="jalali-date-input"
          type="text"
          dir="ltr"
          data-testid="jalali-date-input"
          value={quickInput}
          onChange={(e) => handleQuickInputChange(e.target.value)}
          placeholder="1405/08/06"
          className="field h-9 text-center text-xs"
        />
      </div>
    </div>
  )
}
