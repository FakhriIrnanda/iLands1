'use client'
// Charts for the MADE-UP deformation preview (lib/demoMovement.ts). Every view says "DEMO".
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceArea } from 'recharts'
import { C } from '@/lib/theme'
import { demoMovement, type DemoMode } from '@/lib/demoMovement'
import css from './MapDashboard.module.css'

type Series = ReturnType<typeof demoMovement>
export type MovementView = DemoMode | 'off'

const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' })
const tick = { fontSize: 10, fill: C.textSecondary }
const tooltip = { background: C.surfaceElevated, border: `1px solid ${C.border}`, fontSize: 11, color: C.textPrimary }

export function DemoSwitch({ view, onChange }: { view: MovementView; onChange: (v: MovementView) => void }) {
  const options: [MovementView, string][] = [['live', 'DEMO'], ['interrupted', 'DEMO GAP'], ['off', 'OFF']]
  return (
    <div className={css.seg} role="group" aria-label="Demo deformation data">
      {options.map(([v, label]) => <button key={v} aria-pressed={view === v} onClick={() => onChange(v)}>{label}</button>)}
    </div>
  )
}

/** Block for the station panel: status, a small 24 h line and the last value. */
export function DemoSummary({ series, mode }: { series: Series; mode: DemoMode }) {
  const cut = mode === 'interrupted'
  return (
    <>
      <strong className={cut ? css.cutText : undefined}>{cut ? 'Data interrupted' : 'Not combined yet'}</strong>
      <p>
        {cut ? `Nothing since ${clock(series.lastAt)} in this demo. The value below is old, not current.`
          : `${series.flagged ? 'This demo series has a rise in the last hours.' : 'No rise in this demo series.'} The rule for supporting the weather risk is not set.`}
      </p>
      <div className={css.mini} role="img" aria-label="Demo movement rate, last 24 hours">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 6, right: 4, bottom: 4, left: 4 }}>
            <YAxis hide domain={[0, (max: number) => Math.max(1, max)]} />
            <Line dataKey="rate" stroke={C.textPrimary} strokeWidth={1.6} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className={css.miniMeta}>
        <span>{cut ? 'Last value' : 'Latest'} <b>{series.lastRate.toFixed(2)} mm/day</b></span>
        <span className={cut ? css.cutText : undefined}>{cut ? 'Last update' : 'Updated'} {clock(series.lastAt)}</span>
      </p>
    </>
  )
}

function Chart({ title, series, lines, unit }: { title: string; series: Series; lines: { key: 'rate' | 'e' | 'n' | 'u'; name: string; color: string }[]; unit: string }) {
  const gapFrom = series.points.find(p => p.rate === null)?.t
  return (
    <div className={css.demoCard}>
      <b>{title}</b>
      <span className={css.keyLine}>{lines.map(l => <span key={l.key}><i style={{ background: l.color }} />{l.name}</span>)}</span>
      <div className={css.demoPlot}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 4, right: 8, bottom: 0, left: -22 }}>
            <CartesianGrid stroke={C.border} vertical={false} />
            <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={clock} tick={tick} stroke={C.border} tickCount={6} />
            <YAxis tick={tick} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltip} labelFormatter={t => `${clock(Number(t))} (demo)`} formatter={(v: any, name: any) => [`${Number(v).toFixed(2)} ${unit}`, name]} />
            {gapFrom !== undefined && <ReferenceArea x1={gapFrom} x2={series.points[series.points.length - 1].t} fill={C.watch} fillOpacity={0.12} label={{ value: 'No data', position: 'insideTop', fontSize: 10, fill: C.watch }} />}
            {lines.map(l => <Line key={l.key} dataKey={l.key} name={l.name} stroke={l.color} strokeWidth={1.6} dot={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

/** Bottom drawer: movement rate and displacement over 24 hours. */
export function DemoCharts({ stationName, series }: { stationName: string; series: Series }) {
  return (
    <>
      <p className={css.demoBanner} role="note">DEMO DATA. These lines are made up to preview the layout. They are not measurements and do not change the weather risk.</p>
      <div className={css.demoCharts}>
        <Chart title={`${stationName}: movement rate, 24 h`} series={series} unit="mm/day" lines={[{ key: 'rate', name: 'mm per day', color: C.textPrimary }]} />
        <Chart title="Displacement, 24 h" series={series} unit="mm" lines={[
          { key: 'e', name: 'East', color: C.accent }, { key: 'n', name: 'North', color: 'var(--c-series-rh)' }, { key: 'u', name: 'Up', color: 'var(--c-series-wind)' }]} />
      </div>
    </>
  )
}
