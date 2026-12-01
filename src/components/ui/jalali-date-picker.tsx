'use client'

import * as React from 'react'
import { formatJalali, toJalaliDisplay, PERSIAN_MONTHS } from '@/lib/jalali/adapter'
import { cn } from '@/lib/utils'

interface JalaliDatePickerProps {
  value?: Date
  onChange?: (date: Date) => void
  className?: string
  'data-testid'?: string
}

export function JalaliDatePicker({
  value,
  onChange,
  className,
  'data-testid': dataTestId,
}: JalaliDatePickerProps) {
  const [jalali, setJalali] = React.useState<ReturnType<typeof toJalaliDisplay> | null>(
    value ? toJalaliDisplay(value) : null,
  )

  const handleChange = (next: Date) => {
    setJalali(toJalaliDisplay(next))
    onChange?.(next)
  }

  return (
    <div
      className={cn('flex flex-col gap-3', className)}
      data-testid={dataTestId ?? 'jalali-date-picker'}
    >
      <div
        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
        data-testid="jalali-date-display"
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white text-primary shadow-sm">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-5 w-5"
            aria-hidden
          >
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M8 3v4M16 3v4M3 10h18" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">تاریخ انتخاب‌شده</p>
          <p
            className={
              jalali
                ? 'truncate text-sm font-semibold text-slate-900'
                : 'truncate text-sm font-medium text-slate-400'
            }
          >
            {jalali
              ? `${PERSIAN_MONTHS[jalali.jm - 1]} ${formatJalali(jalali)}`
              : 'هنوز تاریخی انتخاب نشده است'}
          </p>
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="jalali-date-input">
          انتخاب تاریخ
        </label>
        <input
          id="jalali-date-input"
          type="date"
          data-testid="jalali-date-input"
          className="field"
          onChange={(e) => {
            const d = new Date(e.target.value)
            if (!isNaN(d.getTime())) handleChange(d)
          }}
        />
      </div>
    </div>
  )
}
