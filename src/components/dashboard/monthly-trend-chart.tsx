// src/components/dashboard/monthly-trend-chart.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { TrendingUp } from 'lucide-react'
import { toPersianDigits } from '@/lib/jalali/adapter'
import { fa } from '@/lib/translations/fa'

export interface MonthlyTrendDatum {
  monthKey: string
  monthLabelFa: string
  totalBookings: number
  confirmedBookings: number
  netRevenueToman: number
  onlineRevenueToman: number
  cashRevenueToman: number
}

type ChartViewMode = 'combined' | 'revenue' | 'bookings'

interface MonthlyTrendChartProps {
  months: MonthlyTrendDatum[]
}

const REVENUE_COLOR = '#059669' // emerald-600
const CONFIRMED_COLOR = '#2563eb' // primary blue-600
const GRID_COLOR = '#e2e8f0' // slate-200
const AXIS_TEXT_COLOR = '#64748b' // slate-500

function formatFullToman(value: number): string {
  return `${toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(value)))} ${fa.monthlyReports.chart.tomanUnit}`
}

function formatCompactToman(value: number): string {
  if (value === 0) return toPersianDigits('0')
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) {
    const num = Number((value / 1_000_000_000).toFixed(1))
    return `${toPersianDigits(String(num))} ${fa.monthlyReports.chart.billionShort}`
  }
  if (abs >= 1_000_000) {
    const num = Number((value / 1_000_000).toFixed(1))
    return `${toPersianDigits(String(num))} ${fa.monthlyReports.chart.millionShort}`
  }
  if (abs >= 1_000) {
    const num = Math.round(value / 1_000)
    return `${toPersianDigits(String(num))} ${fa.monthlyReports.chart.thousandShort}`
  }
  return toPersianDigits(String(Math.round(value)))
}

function formatPersianInt(value: number): string {
  return toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(value)))
}

interface CustomTooltipProps {
  active?: boolean
  payload?: Array<{
    payload?: MonthlyTrendDatum
  }>
  mode: ChartViewMode
}

function MonthlyTrendTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null
  }
  const datum = payload[0].payload
  const labels = fa.monthlyReports.chart

  return (
    <div
      dir="rtl"
      className="min-w-[220px] rounded-xl border border-slate-200 bg-white/95 p-3.5 text-xs text-slate-800 shadow-lg backdrop-blur-sm"
    >
      <p className="border-b border-slate-100 pb-2 text-xs font-bold text-slate-900">
        {datum.monthLabelFa}
      </p>
      <div className="mt-2.5 space-y-2">
        {(mode === 'combined' || mode === 'revenue') && (
          <div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span
                  className="inline-block h-2 w-2 rounded-sm"
                  style={{ backgroundColor: REVENUE_COLOR }}
                  aria-hidden
                />
                {labels.revenueLabel}
              </span>
              <span className="font-bold text-emerald-700 tabular-nums">
                {formatFullToman(datum.netRevenueToman)}
              </span>
            </div>
            {(datum.onlineRevenueToman > 0 || datum.cashRevenueToman > 0) && (
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                <span>
                  {labels.onlineShareLabel}: {formatCompactToman(datum.onlineRevenueToman)}
                </span>
                <span aria-hidden>·</span>
                <span>
                  {labels.cashShareLabel}: {formatCompactToman(datum.cashRevenueToman)}
                </span>
              </p>
            )}
          </div>
        )}

        {(mode === 'combined' || mode === 'bookings') && (
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="inline-block h-2 w-2 rounded-sm"
                style={{ backgroundColor: CONFIRMED_COLOR }}
                aria-hidden
              />
              {labels.confirmedLabel}
            </span>
            <span className="font-bold text-blue-700 tabular-nums">
              {formatPersianInt(datum.confirmedBookings)} {labels.bookingUnit}
              {datum.totalBookings !== datum.confirmedBookings && (
                <span className="ms-1 font-normal text-slate-500">
                  / {formatPersianInt(datum.totalBookings)}
                </span>
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

export function MonthlyTrendChart({ months }: MonthlyTrendChartProps) {
  const [mounted, setMounted] = useState(false)
  const [mode, setMode] = useState<ChartViewMode>('combined')

  useEffect(() => {
    setMounted(true)
  }, [])

  const labels = fa.monthlyReports.chart

  const chartData = useMemo(
    () =>
      months.map((m) => ({
        monthKey: m.monthKey,
        monthLabelFa: m.monthLabelFa,
        totalBookings: m.totalBookings,
        confirmedBookings: m.confirmedBookings,
        netRevenueToman: m.netRevenueToman,
        onlineRevenueToman: m.onlineRevenueToman,
        cashRevenueToman: m.cashRevenueToman,
      })),
    [months],
  )

  const hasData = useMemo(
    () => chartData.some((d) => d.netRevenueToman > 0 || d.confirmedBookings > 0),
    [chartData],
  )

  const showRevenue = mode === 'combined' || mode === 'revenue'
  const showBookings = mode === 'combined' || mode === 'bookings'

  const viewModes: Array<{ id: ChartViewMode; label: string }> = [
    { id: 'combined', label: labels.modeCombined },
    { id: 'revenue', label: labels.modeRevenue },
    { id: 'bookings', label: labels.modeBookings },
  ]

  return (
    <div
      className="mt-5 border-t border-slate-100 pt-5"
      data-testid="monthly-trend-chart"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">{labels.title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{labels.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Quiet inline legend (unboxed) */}
          <div className="hidden items-center gap-4 text-xs text-slate-600 sm:flex">
            {showRevenue && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: REVENUE_COLOR }}
                  aria-hidden
                />
                {labels.revenueLabel}
              </span>
            )}
            {showBookings && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-sm"
                  style={{ backgroundColor: CONFIRMED_COLOR }}
                  aria-hidden
                />
                {labels.confirmedLabel}
              </span>
            )}
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1"
            role="group"
            aria-label={labels.title}
          >
            {viewModes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                data-testid={`chart-mode-${item.id}`}
                aria-pressed={mode === item.id}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                  mode === item.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile legend */}
      <div className="mt-3 flex items-center gap-4 text-xs text-slate-600 sm:hidden">
        {showRevenue && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: REVENUE_COLOR }}
              aria-hidden
            />
            {labels.revenueLabel}
          </span>
        )}
        {showBookings && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: CONFIRMED_COLOR }}
              aria-hidden
            />
            {labels.confirmedLabel}
          </span>
        )}
      </div>

      {!hasData ? (
        <div
          className="mt-4 flex h-[240px] flex-col items-center justify-center rounded-xl bg-slate-50/70 px-6 text-center"
          data-testid="monthly-trend-empty"
        >
          <TrendingUp className="h-6 w-6 text-slate-400" aria-hidden />
          <p className="mt-2.5 text-sm font-semibold text-slate-700">{labels.emptyTitle}</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">{labels.emptyHint}</p>
        </div>
      ) : (
        <div className="mt-4 h-[300px] w-full min-w-0" dir="ltr">
          {!mounted ? (
            <div className="flex h-full items-center justify-center rounded-xl bg-slate-50/60 text-xs text-slate-500">
              {labels.loading}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 12, right: 16, left: 12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="monthlyRevenueFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={REVENUE_COLOR} stopOpacity={0.22} />
                    <stop offset="95%" stopColor={REVENUE_COLOR} stopOpacity={0.02} />
                  </linearGradient>
                </defs>

                <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />

                <XAxis
                  dataKey="monthLabelFa"
                  tick={{ fill: AXIS_TEXT_COLOR, fontSize: 11 }}
                  axisLine={{ stroke: GRID_COLOR }}
                  tickLine={false}
                  interval={chartData.length > 8 ? 1 : 0}
                  dy={6}
                />

                {showRevenue && (
                  <YAxis
                    yAxisId="revenue"
                    orientation="left"
                    tickFormatter={(v) => formatCompactToman(Number(v))}
                    tick={{ fill: AXIS_TEXT_COLOR, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    allowDecimals={false}
                  />
                )}

                {showBookings && (
                  <YAxis
                    yAxisId="bookings"
                    orientation={showRevenue ? 'right' : 'left'}
                    tickFormatter={(v) => formatPersianInt(Number(v))}
                    tick={{ fill: AXIS_TEXT_COLOR, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                    allowDecimals={false}
                  />
                )}

                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={<MonthlyTrendTooltip mode={mode} />}
                />

                {showBookings && (
                  <Bar
                    yAxisId="bookings"
                    dataKey="confirmedBookings"
                    name={labels.confirmedLabel}
                    fill={CONFIRMED_COLOR}
                    fillOpacity={mode === 'combined' ? 0.78 : 0.9}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={mode === 'combined' ? 28 : 42}
                  />
                )}

                {showRevenue &&
                  (mode === 'revenue' ? (
                    <Area
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="netRevenueToman"
                      name={labels.revenueLabel}
                      stroke={REVENUE_COLOR}
                      strokeWidth={2.5}
                      fill="url(#monthlyRevenueFill)"
                      activeDot={{ r: 5, fill: REVENUE_COLOR, stroke: '#ffffff', strokeWidth: 2 }}
                      dot={{ r: 3.5, fill: '#ffffff', stroke: REVENUE_COLOR, strokeWidth: 2 }}
                    />
                  ) : (
                    <>
                      <Area
                        yAxisId="revenue"
                        type="monotone"
                        dataKey="netRevenueToman"
                        name={labels.revenueLabel}
                        stroke="none"
                        fill="url(#monthlyRevenueFill)"
                        tooltipType="none"
                      />
                      <Line
                        yAxisId="revenue"
                        type="monotone"
                        dataKey="netRevenueToman"
                        name={labels.revenueLabel}
                        stroke={REVENUE_COLOR}
                        strokeWidth={2.5}
                        activeDot={{ r: 5, fill: REVENUE_COLOR, stroke: '#ffffff', strokeWidth: 2 }}
                        dot={{ r: 3.5, fill: '#ffffff', stroke: REVENUE_COLOR, strokeWidth: 2 }}
                      />
                    </>
                  ))}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  )
}
