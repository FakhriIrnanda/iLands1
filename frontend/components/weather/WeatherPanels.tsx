'use client'
import type { ReactNode } from 'react'
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts'
import { C, GLASS, fade } from '@/lib/theme'
import type { WeatherPayload } from '@/lib/weatherTypes'

const MONO = "'IBM Plex Mono',monospace"

interface WxState { wx: WeatherPayload | null; loading: boolean; error: boolean }

// ─── shared bits ─────────────────────────────────────────────────────────────
const tick = { fontSize: 10, fill: C.textSecondary }
const tipStyle = { background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11, color: C.textPrimary }
const hh = (t: string) => t.slice(11, 16)

function Card({ title, sub, badge, height = 220, children }: { title: string; sub: string; badge?: ReactNode; height?: number; children: ReactNode }) {
  return (
    <div style={{ ...GLASS, border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div style={{ padding: '10px 14px 8px', borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 3, height: 12, background: C.accent, display: 'inline-block' }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: C.textPrimary, letterSpacing: '0.03em' }}>{title}</span>
        <span style={{ fontSize: 9.5, color: C.textSecondary }}>{sub}</span>
        <span style={{ marginLeft: 'auto' }}>{badge}</span>
      </div>
      <div style={{ height, padding: '8px 8px 4px' }}>{children}</div>
    </div>
  )
}

function Body({ s, children }: { s: WxState; children: ReactNode }) {
  const msg = s.error ? 'Weather data unavailable' : (!s.wx ? 'Loading weather…' : '')
  if (msg) {
    return <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: s.error ? C.warning : C.textSecondary }}>{msg}</div>
  }
  return <>{children}</>
}

// ─── Past 24 h: temp / humidity / visibility ─────────────────────────────────
function TempHumidityVis({ s, height }: { s: WxState; height?: number }) {
  return (
    <Card height={height} title="Temp / Humidity / Visibility" sub="(Past 24 hours)">
      <Body s={s}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={s.wx?.past ?? []} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="t" tickFormatter={hh} tick={tick} interval={3} stroke={C.border} />
            <YAxis yAxisId="l" tick={tick} stroke={C.border} unit="°" />
            <YAxis yAxisId="r" orientation="right" domain={[0, 100]} tick={tick} stroke={C.border} unit="%" />
            <YAxis yAxisId="v" hide domain={[0, 'auto']} />
            <Tooltip contentStyle={tipStyle} labelFormatter={(t) => String(t).replace('T', ' ')} formatter={(v: any, n: any) => [typeof v === 'number' ? v.toFixed(1) : '—', n]} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Line yAxisId="l" type="monotone" dataKey="temp" name="Temp (°C)" stroke="var(--c-warning)" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="r" type="monotone" dataKey="rh" name="Humidity (%)" stroke="var(--c-series-rh)" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="v" type="monotone" dataKey="vis" name="Visibility (km)" stroke="var(--c-series-wind)" dot={false} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Body>
    </Card>
  )
}

// ─── Past 24 h: rainfall / wind ──────────────────────────────────────────────
function RainWind({ s, height }: { s: WxState; height?: number }) {
  return (
    <Card height={height} title="Rainfall / Wind" sub="(Past 24 hours)">
      <Body s={s}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={s.wx?.past ?? []} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="t" tickFormatter={hh} tick={tick} interval={3} stroke={C.border} />
            <YAxis yAxisId="l" tick={tick} stroke={C.border} domain={[0, (m: number) => Math.max(2, Math.ceil(m))]} unit="mm" />
            <YAxis yAxisId="r" orientation="right" tick={tick} stroke={C.border} domain={[0, (m: number) => Math.max(4, Math.ceil(m))]} unit="m/s" />
            <Tooltip contentStyle={tipStyle} labelFormatter={(t) => String(t).replace('T', ' ')} formatter={(v: any, n: any) => [typeof v === 'number' ? v.toFixed(1) : '—', n]} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Bar yAxisId="l" dataKey="rain" name="Rain (mm/h)" fill={C.accent} isAnimationActive={false} />
            <Line yAxisId="r" type="monotone" dataKey="wind" name="Wind (m/s)" stroke="var(--c-series-wind)" dot={false} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Body>
    </Card>
  )
}

// ─── Next 144 h forecast with wind arrows ────────────────────────────────────
// Arrow points where the wind is going (meteorological dir = where it comes from).
function WindArrow(props: any) {
  const { cx, cy, payload, index } = props
  if (index % 6 !== 0 || payload?.dir == null || cx == null || cy == null) return <g />
  return (
    <g transform={`translate(${cx},${cy}) rotate(${payload.dir + 180})`} stroke="var(--c-series-rh)" strokeWidth={1.5} fill="none" strokeLinecap="round">
      <line x1={0} y1={7} x2={0} y2={-7} />
      <polyline points="-3,-3 0,-7 3,-3" />
    </g>
  )
}

function Forecast144({ s, height }: { s: WxState; height?: number }) {
  const rows = (s.wx?.forecast ?? []).map(h => ({ ...h, arrow: 1 }))
  const missing = s.wx?.missingHours ?? 0
  return (
    <Card
      height={height}
      title="High-resolution Forecast" sub="(Next 144 hours)"
      badge={missing > 0 ? <span style={{ fontSize: 9.5, color: C.watch, border: `1px solid ${fade(C.watch,'66')}`, padding: '2px 8px', fontFamily: MONO }}>Missing hours: {missing}</span> : null}
    >
      <Body s={s}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="t" tickFormatter={(t: string) => `${t.slice(5, 10)} ${t.slice(11, 13)}h`} tick={tick} interval={23} stroke={C.border} />
            <YAxis yAxisId="l" tick={tick} stroke={C.border} unit="°" domain={['auto', 'auto']} />
            <YAxis yAxisId="r" orientation="right" tick={tick} stroke={C.border} domain={[0, (m: number) => Math.max(2, Math.ceil(m))]} unit="mm" />
            <YAxis yAxisId="a" hide domain={[0, 1]} />
            <Tooltip contentStyle={tipStyle} labelFormatter={(t) => String(t).replace('T', ' ')} formatter={(v: any, n: any) => [typeof v === 'number' ? v.toFixed(1) : '—', n]} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Bar yAxisId="r" dataKey="rain" name="Rain (mm/h)" fill={C.accent} isAnimationActive={false} />
            <Line yAxisId="l" type="monotone" dataKey="temp" name="Temp (°C)" stroke="var(--c-warning)" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="a" dataKey="arrow" name="Wind direction" stroke="none" dot={<WindArrow />} activeDot={false} isAnimationActive={false} legendType="none" tooltipType="none" />
          </ComposedChart>
        </ResponsiveContainer>
      </Body>
    </Card>
  )
}

export function WeatherCharts({ wx, loading, error, columns, flush, height }: WxState & { columns: string; flush?: boolean; height?: number }) {
  const s = { wx, loading, error }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 10, padding: flush ? 0 : 10, flexShrink: 0 }}>
      <TempHumidityVis s={s} height={height} />
      <RainWind s={s} height={height} />
      <Forecast144 s={s} height={height} />
    </div>
  )
}
