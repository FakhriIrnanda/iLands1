'use client'
import { Bar, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { HourlyPoint } from '@/lib/dailyReport'
import { chartRows } from '@/lib/dailyReportView'
import { C } from '@/lib/theme'

// Past 24 h and next 72 h for one site: rain as bars, temperature as a line. Missing hours stay gaps, never 0.
export default function HourlyChart({ points }: { points: HourlyPoint[] }) {
  const rows = chartRows(points).map((r, i) => ({ ...r, i }))
  const firstForecast = rows.find(r => r.forecast)?.i
  return (
    <div style={{ width: '100%', height: '100%' }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <XAxis dataKey="i" interval={5} tick={{ fontSize: 10, fill: C.textSecondary }}
            tickFormatter={(i: number) => rows[i]?.label ?? ''} />
          <YAxis yAxisId="rain" width={34} tick={{ fontSize: 10, fill: C.textSecondary }} unit=" mm" />
          <YAxis yAxisId="temp" orientation="right" width={40} tick={{ fontSize: 10, fill: C.textSecondary }} unit="°" domain={['auto', 'auto']} />
          <Tooltip
            labelFormatter={(i: number) => `${rows[i]?.label ?? ''}${rows[i]?.forecast ? ' (forecast)' : ' (past)'}`}
            formatter={(v, name) => [v === null || v === undefined ? 'unavailable' : `${v}${name === 'rain' ? ' mm' : ' °C'}`, name === 'rain' ? 'Rain' : 'Temperature']}
            contentStyle={{ background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11 }} />
          {firstForecast !== undefined && <ReferenceLine yAxisId="rain" x={firstForecast} stroke={C.watch} strokeDasharray="4 3" label={{ value: 'forecast →', fontSize: 10, fill: C.watch, position: 'insideTopLeft' }} />}
          <Bar yAxisId="rain" dataKey="rain" fill={C.accent} isAnimationActive={false} />
          <Line yAxisId="temp" dataKey="temp" stroke={C.warning} dot={false} connectNulls={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
