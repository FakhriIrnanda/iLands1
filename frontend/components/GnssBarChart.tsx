'use client'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { C } from '@/lib/theme'

// Recorded horizontal velocity only: no projection and no reference lines. A missing value stays a gap.
export default function GnssBarChart({ rows }: { rows: { date: string; label: string; v: number | null }[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <XAxis dataKey="label" interval={4} tick={{ fontSize: 10, fill: C.textSecondary }} />
        <YAxis width={40} tick={{ fontSize: 10, fill: C.textSecondary }} />
        <Tooltip
          labelFormatter={label => `Record of ${label}`}
          formatter={v => [`${v} mm/day`, 'Horizontal velocity']}
          contentStyle={{ background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11 }} />
        <Bar dataKey="v" fill={C.accent} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}
