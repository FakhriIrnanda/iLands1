'use client'
import type { ReactNode } from 'react'
import { ResponsiveContainer, ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts'
import { C, GLASS } from '@/lib/theme'
import { worstRisk, RAIN_24H_MM, type WxRisk } from '@/lib/weatherRisk'
import type { WeatherPayload } from '@/lib/weatherTypes'
import type { RfPayload } from '@/lib/weatherRf'

const MONO = "'IBM Plex Mono',monospace"

export function wxColor(r: WxRisk | null | undefined) {
  if (r === 'HIGH')   return C.critical
  if (r === 'MEDIUM') return C.warning
  if (r === 'LOW')    return C.normal
  return C.textSecondary
}
const wxLabel = (r: WxRisk | null | undefined) => r === 'HIGH' ? 'High' : r === 'MEDIUM' ? 'Medium' : r === 'LOW' ? 'Low' : 'No data'

interface WxState { wx: WeatherPayload | null; loading: boolean; error: boolean }

// ─── shared bits ─────────────────────────────────────────────────────────────
const tick = { fontSize: 10, fill: C.textSecondary }
const tipStyle = { background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11, color: C.textPrimary }
const hh = (t: string) => t.slice(11, 16)

function Card({ title, sub, badge, children }: { title: string; sub: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ ...GLASS, border: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div style={{ padding: '10px 14px 8px', borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 3, height: 12, background: C.accent, display: 'inline-block' }} />
        <span style={{ fontSize: 11, fontWeight: 700, color: C.textPrimary, letterSpacing: '0.03em' }}>{title}</span>
        <span style={{ fontSize: 9.5, color: C.textSecondary }}>{sub}</span>
        <span style={{ marginLeft: 'auto' }}>{badge}</span>
      </div>
      <div style={{ height: 220, padding: '8px 8px 4px' }}>{children}</div>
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
function TempHumidityVis({ s }: { s: WxState }) {
  return (
    <Card title="Temp / Humidity / Visibility" sub="(Past 24 hours)">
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
            <Line yAxisId="l" type="monotone" dataKey="temp" name="Temp (°C)" stroke="#E36A2C" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="r" type="monotone" dataKey="rh" name="Humidity (%)" stroke="#2FC4B2" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="v" type="monotone" dataKey="vis" name="Visibility (km)" stroke="#8B7CF6" dot={false} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Body>
    </Card>
  )
}

// ─── Past 24 h: rainfall / wind ──────────────────────────────────────────────
function RainWind({ s }: { s: WxState }) {
  return (
    <Card title="Rainfall / Wind" sub="(Past 24 hours)">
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
            <Line yAxisId="r" type="monotone" dataKey="wind" name="Wind (m/s)" stroke="#8B7CF6" dot={false} strokeWidth={2} isAnimationActive={false} />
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
    <g transform={`translate(${cx},${cy}) rotate(${payload.dir + 180})`} stroke="#2FC4B2" strokeWidth={1.5} fill="none" strokeLinecap="round">
      <line x1={0} y1={7} x2={0} y2={-7} />
      <polyline points="-3,-3 0,-7 3,-3" />
    </g>
  )
}

function Forecast144({ s }: { s: WxState }) {
  const rows = (s.wx?.forecast ?? []).map(h => ({ ...h, arrow: 1 }))
  const missing = s.wx?.missingHours ?? 0
  return (
    <Card
      title="High-resolution Forecast" sub="(Next 144 hours)"
      badge={missing > 0 ? <span style={{ fontSize: 9.5, color: C.watch, border: `1px solid ${C.watch}66`, padding: '2px 8px', fontFamily: MONO }}>Missing hours: {missing}</span> : null}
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
            <Line yAxisId="l" type="monotone" dataKey="temp" name="Temp (°C)" stroke="#E36A2C" dot={false} strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="a" dataKey="arrow" name="Wind direction" stroke="none" dot={<WindArrow />} activeDot={false} isAnimationActive={false} legendType="none" tooltipType="none" />
          </ComposedChart>
        </ResponsiveContainer>
      </Body>
    </Card>
  )
}

export function WeatherCharts({ wx, loading, error, columns, flush }: WxState & { columns: string; flush?: boolean }) {
  const s = { wx, loading, error }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns, gap: 10, padding: flush ? 0 : 10, flexShrink: 0 }}>
      <TempHumidityVis s={s} />
      <RainWind s={s} />
      <Forecast144 s={s} />
    </div>
  )
}

// ─── 5-day weather risk (overlay on the map) ────────────────────────────────
export function FiveDayRisk({ wx, loading, error, rf }: WxState & { rf?: RfPayload | null }) {
  const days = wx?.days ?? []
  // Day k of the panel = local today + k. Use the risk model when it has an answer for that day,
  // otherwise fall back to the rain rule (so the panel never goes blank if the backend is down).
  const base = wx?.nowTime ? new Date(wx.nowTime.slice(0, 10) + 'T00:00:00Z').getTime() : 0
  const rfFor = (k: number) => {
    if (!rf || !base) return null
    const date = new Date(base + k * 86400000).toISOString().slice(0, 10)
    const d = rf.days.find(x => x.date === date)
    return d && d.ok && d.level ? d : null
  }
  const usingRf = days.some((_, k) => rfFor(k))
  return (
    <div style={{ background: 'linear-gradient(to top, rgba(7,17,27,0.92), rgba(7,17,27,0.6))', border: `1px solid ${C.border}`, padding: '8px 14px 10px' }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.textPrimary, letterSpacing: '0.1em', textAlign: 'center', marginBottom: 8 }}>
        ⚠ 5-DAY WEATHER RISK
        <span style={{ marginLeft: 8, fontSize: 8.5, fontWeight: 600, letterSpacing: '0.05em', color: usingRf ? C.watch : C.textSecondary, border: `1px solid ${usingRf ? C.watch + '66' : C.border}`, padding: '1px 6px', borderRadius: 8, fontFamily: MONO }}>
          {usingRf ? 'RISK MODEL · EXPERIMENTAL' : 'RAIN RULE'}
        </span>
      </div>
      {days.length === 0 ? (
        <div style={{ fontSize: 10, textAlign: 'center', color: error ? C.warning : C.textSecondary }}>
          {error ? 'Weather data unavailable' : loading ? 'Loading…' : '—'}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${days.length}, 1fr)`, gap: 8 }}>
          {days.map((d, k) => {
            const m = rfFor(k)
            const risk = m ? m.level! : d.risk
            const mm = m ? (m.rainDay ?? null) : d.rain24
            const tip = m
              ? `Risk model (experimental) score ${m.score?.toFixed(2)} · rain ${mm ?? '—'} mm on this calendar day`
              : d.rain24 != null ? `Rain rule: forecast rain ${d.rain24} mm / 24 h` : 'No rain data'
            return (
              <div key={d.lead} style={{ textAlign: 'center' }} title={tip}>
                <div style={{ fontSize: 10, fontWeight: 700, color: C.textPrimary, marginBottom: 4 }}>
                  {d.label} <span style={{ color: C.textSecondary, fontWeight: 400 }}>{d.lead}</span>
                </div>
                <div style={{ height: 6, borderRadius: 3, background: wxColor(risk), opacity: risk ? 1 : 0.35 }} />
                <div style={{ fontSize: 10, fontWeight: 700, color: wxColor(risk), marginTop: 4, fontFamily: MONO }}>
                  {wxLabel(risk)}{mm != null ? ` · ${mm}mm` : ''}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Integrated warning (deformation + weather) ─────────────────────────────
export function IntegratedWarning({ siteName, deformRisk, deformationInOverall = true, wx, loading, error, rf }: {
  siteName: string; deformRisk: WxRisk | null; rf?: RfPayload | null
  deformationInOverall?: boolean    // false = the overall status follows the weather risk only; the deformation box is still shown
} & WxState) {
  // Weather risk = risk model level for today when available, else the rain rule.
  const todayDate = wx?.nowTime ? wx.nowTime.slice(0, 10) : null
  const rfToday = rf?.days.find(x => x.date === todayDate)
  const usingRf = !!(rfToday && rfToday.ok && rfToday.level)
  const weatherRisk: WxRisk | null = usingRf ? (rfToday!.level as WxRisk) : (wx?.weatherRisk ?? null)
  const overall = deformationInOverall ? worstRisk(deformRisk, weatherRisk) : (weatherRisk ?? 'LOW')
  const col = wxColor(overall)
  const weatherKnown = weatherRisk != null

  const parts: string[] = []
  parts.push(deformRisk === 'LOW' ? 'Deformation is stable' : deformRisk ? 'Deformation rate is elevated' : 'Deformation data unavailable')
  parts.push(weatherKnown ? (weatherRisk === 'LOW' ? 'weather risk is low' : `weather risk is ${wxLabel(weatherRisk).toLowerCase()}`) : (loading ? 'weather loading' : error ? 'weather data unavailable' : 'weather risk unknown'))
  const weatherText = parts[1].charAt(0).toUpperCase() + parts[1].slice(1) + '.'
  const message = deformationInOverall ? parts[0] + ' and ' + parts[1] + '.' : weatherText

  return (
    <div style={{ ...GLASS, border: `1px solid ${col}66`, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '10px 14px', borderBottom: `1px solid ${C.border}`, display: 'flex', alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: C.textPrimary, letterSpacing: '0.04em' }}>Integrated Warning</span>
        <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 700, color: col, border: `1px solid ${col}66`, padding: '2px 10px', borderRadius: 10, fontFamily: MONO }}>{wxLabel(overall)}</span>
      </div>
      <div style={{ padding: '14px', display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ width: 40, height: 46, background: col, clipPath: 'polygon(50% 0, 100% 15%, 100% 60%, 50% 100%, 0 60%, 0 15%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.surfaceDeep, fontWeight: 800, fontSize: 18, flexShrink: 0 }}>!</div>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700, color: col, lineHeight: 1.1 }}>{wxLabel(overall)}</div>
          <div style={{ fontSize: 11, color: C.textPrimary, lineHeight: 1.4, marginTop: 4 }}>{message}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: `1px solid ${C.border}` }}>
        {[['Deformation risk', deformRisk], ['Weather risk', weatherRisk]].map(([label, r], i) => (
          <div key={label as string} style={{ padding: '10px 14px', borderLeft: i ? `1px solid ${C.border}` : 'none' }}>
            <div style={{ fontSize: 10, color: C.textSecondary }}>{label as string}</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: wxColor(r as WxRisk | null) }}>{wxLabel(r as WxRisk | null)}</div>
          </div>
        ))}
      </div>
      <div style={{ padding: '6px 14px 8px', borderTop: `1px solid ${C.border}`, fontSize: 9, color: C.textSecondary, lineHeight: 1.5 }}>
        {siteName}. {usingRf
          ? 'Weather risk = risk model (experimental), today.'
          : `Weather risk = forecast rain next 24 h (≥${RAIN_24H_MM.medium} mm medium, ≥${RAIN_24H_MM.high} mm high).`} Deformation: demo dataset.
      </div>
    </div>
  )
}
