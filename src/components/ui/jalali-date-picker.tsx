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
  const [jalali, setJalali] = React.useState(
    value ? toJalaliDisplay(value) : toJalaliDisplay(new Date()),
  )

  const handleChange = (next: Date) => {
    setJalali(toJalaliDisplay(next))
    onChange?.(next)
  }

  return (
    <div
      className={cn('flex flex-col gap-2', className)}
      data-testid={dataTestId ?? 'jalali-date-picker'}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground" data-testid="jalali-date-display">
        {PERSIAN_MONTHS[jalali.jm - 1]} {formatJalali(jalali)}
      </div>
      <input
        type="date"
        data-testid="jalali-date-input"
        className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        onChange={(e) => {
          const d = new Date(e.target.value)
          if (!isNaN(d.getTime())) handleChange(d)
        }}
      />
    </div>
  )
}
