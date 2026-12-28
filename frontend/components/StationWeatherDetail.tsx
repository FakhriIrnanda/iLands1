'use client'
import { useEffect, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Bar, Cell, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts'
import { C } from '@/lib/theme'
import { rainOutlook, DRY_BELOW_MM, OUTLOOK_HOURS } from '@/lib/rainOutlook'
import type { WeatherPayload } from '@/lib/weatherTypes'
import css from './StationDetail.module.css'

const PHONE_HOURS_AHEAD = 48       // 72 + 24 bars are too thin to read on a phone
const tick = { fontSize: 10, fill: C.textSecondary }
const tooltip = { background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11, color: C.textPrimary }

const day = (t: string) => new Date(t.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const when = (t: string) => `${day(t)}, ${t.slice(11, 16)}`

function Card({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className={css.card}><span>{label}</span><b>{value}</b><em>{note}</em></div>
}

function usePhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 860px)')
    const update = () => setPhone(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone
}

/** When the rain falls: summary cards and hourly bars from 24 hours ago to 72 hours ahead. */
export function RainByHour({ wx, error }: { wx: WeatherPayload | null; error: boolean }) {
  const phone = usePhone()
  const title = <h2>WHEN IS THE RAIN? LAST 24 HOURS AND THE HOURS AHEAD</h2>
  if (!wx) return <section className={css.panel}>{title}<p className={css.empty}>{error ? 'Hourly weather is unavailable.' : 'Loading hourly weather…'}</p></section>

  const o = rainOutlook(wx.forecast)
  const ahead = wx.forecast.slice(0, phone ? PHONE_HOURS_AHEAD : OUTLOOK_HOURS)
  const hours = [...wx.past, ...ahead].map((h, i) => ({ t: h.t, rain: h.rain, past: i < wx.past.length }))
  const midnights = hours.filter(h => h.t.endsWith('00:00')).map(h => h.t)
  const total = (v: number | null) => v === null ? 'Unavailable' : `${v.toFixed(1)} mm`

  return (
    <section className={css.panel}>
      {title}
      <div className={css.cards}>
        <Card label={`Heaviest hour in ${OUTLOOK_HOURS} h`} value={o.peak ? `${o.peak.rain.toFixed(1)} mm/h` : o.missing ? 'Unavailable' : 'No rain'} note={o.peak ? when(o.peak.t) : 'forecast'} />
        <Card label="Next 24 hours" value={total(o.next24.total)} note={`${o.next24.wetHours} hours with rain`} />
        <Card label={`Next ${OUTLOOK_HOURS} hours`} value={total(o.all.total)} note={`${o.all.wetHours} hours with rain`} />
        <Card label="Longest dry spell in forecast" value={o.dry.hours ? `${o.dry.hours} hours` : 'None'} note={o.dry.from ? `from ${when(o.dry.from)}` : `under ${DRY_BELOW_MM} mm/h`} />
      </div>
      <div className={css.hourChart} role="img" aria-label="Hourly rain, past and forecast">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={hours} margin={{ top: 14, right: 4, bottom: 0, left: -18 }} barCategoryGap={1}>
            <CartesianGrid stroke={C.border} vertical={false} />
            <XAxis dataKey="t" ticks={midnights} tickFormatter={day} tick={tick} stroke={C.border} interval={0} />
            <YAxis tick={tick} axisLine={false} tickLine={false} domain={[0, (max: number) => Math.max(2, Math.ceil(max))]} />
            <Tooltip contentStyle={tooltip} cursor={{ fill: 'rgba(255,255,255,0.05)' }} labelFormatter={t => when(String(t))}
              formatter={(v: any, _n: any, item: any) => [`${Number(v).toFixed(1)} mm${item?.payload?.past ? '' : ' forecast'}`, 'Rain']} />
            {midnights.map(t => <ReferenceLine key={t} x={t} stroke="rgba(232,240,248,0.18)" strokeDasharray="3 3" />)}
            {wx.past.length > 0 && <ReferenceLine x={wx.past[wx.past.length - 1].t} stroke={C.textPrimary} label={{ value: 'Now', position: 'top', fontSize: 10, fill: C.textPrimary }} />}
            <Bar dataKey="rain" isAnimationActive={false}>
              {hours.map(h => <Cell key={h.t} fill={C.accent} fillOpacity={h.past ? 0.5 : 1} />)}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className={css.hint}>
        Hourly ECMWF forecast (via Open-Meteo), not a gauge. Forecast timing can be wrong, more so further ahead. A dry spell does not mean the slope is safe.
        {phone ? ` The chart shows ${PHONE_HOURS_AHEAD} hours ahead on a small screen; the cards cover ${OUTLOOK_HOURS}.` : ' Rain beyond the chart is not included, so a peak near its end may not be the peak of that spell.'}
        {o.missing ? ` ${o.missing} forecast hours are missing; they are not counted as dry.` : ''}
        {error ? ' The latest refresh failed.' : ''}
      </p>
    </section>
  )
}

/** Soil moisture estimate: past days as a solid line, the next 72 hours dashed. */
export function SoilMoisture({ wx, error }: { wx: WeatherPayload | null; error: boolean }) {
  const title = <h2>SOIL MOISTURE, TOP 7 CM</h2>
  const soil = wx?.soil ?? []
  const nowIdx = wx ? soil.filter(s => s.t <= wx.nowTime).length - 1 : -1
  const now = soil[nowIdx]?.v ?? null
  if (!wx || now === null) {
    return <section className={css.panel}>{title}<p className={css.empty}>{wx || error ? 'Soil moisture is unavailable.' : 'Loading soil moisture…'}</p></section>
  }

  const weekAgo = soil[nowIdx - 168]?.v ?? null
  const last = soil[soil.length - 1]
  const aheadHours = soil.length - 1 - nowIdx
  const change = (a: number, b: number) => `${a - b >= 0 ? '+' : ''}${(a - b).toFixed(3)}`
  const points = soil.map((s, i) => ({ t: s.t, past: i <= nowIdx ? s.v : null, ahead: i >= nowIdx ? s.v : null }))
  const midnights = soil.filter(s => s.t.endsWith('00:00')).map(s => s.t)

  return (
    <section className={css.panel}>
      {title}
      <div className={`${css.cards} ${css.twoCards}`}>
        <Card label="Now" value={now.toFixed(2)} note={weekAgo === null ? 'no value 7 days ago' : `${change(now, weekAgo)} vs 7 days ago`} />
        <Card label={`In ${aheadHours} hours (forecast)`} value={last?.v == null ? '—' : last.v.toFixed(2)} note={last?.v == null ? 'unavailable' : `${change(last.v, now)} vs now`} />
      </div>
      <div className={css.soilChart} role="img" aria-label="Soil moisture over time">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 14, right: 8, bottom: 0, left: -14 }}>
            <CartesianGrid stroke={C.border} vertical={false} />
            <XAxis dataKey="t" ticks={midnights} tickFormatter={day} tick={tick} stroke={C.border} minTickGap={18} />
            <YAxis tick={tick} axisLine={false} tickLine={false} domain={[(min: number) => Math.floor((min - 0.02) * 20) / 20, (max: number) => Math.ceil((max + 0.02) * 20) / 20]} tickFormatter={v => Number(v).toFixed(2)} />
            <Tooltip contentStyle={tooltip} labelFormatter={t => when(String(t))} formatter={(v: any, name: any) => [`${Number(v).toFixed(3)} m³/m³`, name === 'ahead' ? 'Forecast' : 'Estimate']} />
            <ReferenceLine x={soil[nowIdx].t} stroke={C.textPrimary} label={{ value: 'Now', position: 'top', fontSize: 10, fill: C.textPrimary }} />
            <Line dataKey="past" stroke={C.accent} strokeWidth={1.8} dot={false} isAnimationActive={false} />
            <Line dataKey="ahead" stroke={C.accent} strokeWidth={1.8} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className={css.hint}>Weather model estimate in m³/m³, not a sensor at the site. The scale does not start at zero. No danger threshold is set.</p>
    </section>
  )
}
