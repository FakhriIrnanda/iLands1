'use client'
import { useEffect } from 'react'
import { Pause, Play } from 'lucide-react'
import { C } from '@/lib/theme'
import { GRID_HOURS, GRID_NOW_IDX, type WeatherGrid } from '@/lib/weatherTypes'
import { RAMPS, hourLabel, legendGradient, type WxKey } from '@/lib/wxField'
import { WIND_LEGEND_MAX, windGradient } from './WindParticles'
import css from '../MapDashboard.module.css'

export type WxVar = WxKey | 'none'
export const STEP = 6                     // hours per slider step
const PLAY_STEP = 0.5, PLAY_MS = 110                        // ~4.5 h of forecast per second
export const MIN_HOUR = GRID_NOW_IDX - 3 * STEP   // 18 h ago; steps stay lined up with "now"
export const MAX_HOUR = GRID_HOURS - 1
export const NOW_HOUR = GRID_NOW_IDX

const OPTIONS: { key: WxVar; label: string; unit: string }[] = [
  { key: 'rain', label: 'Rain', unit: 'mm / 3 h' },
  { key: 'temp', label: 'Temperature', unit: '°C' },
  { key: 'cloud', label: 'Cloud cover', unit: '%' },
  { key: 'none', label: 'No colour layer', unit: '' },
]

export function WxPanel({ variable, onVariable, wind, onWind, speed, onSpeed, grid, gridError }: {
  variable: WxVar; onVariable: (v: WxVar) => void
  wind: boolean; onWind: (b: boolean) => void
  speed: number; onSpeed: (n: number) => void
  grid: WeatherGrid | null; gridError: boolean
}) {
  return (
    <div className={css.wxPanel}>
      <div role="radiogroup" aria-label="Map layer">
        {OPTIONS.map(o => {
          const on = variable === o.key
          return (
            <div key={o.key} role="radio" aria-checked={on} tabIndex={0} className={css.wxOpt}
              onClick={() => onVariable(o.key)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onVariable(o.key) } }}>
              <span className={css.radio} data-on={on}>{on && <i />}</span>
              <span style={{ color: on ? C.textPrimary : C.textSecondary }}>{o.label}</span>
              <small>{o.unit}</small>
            </div>
          )
        })}
      </div>
      <label className={css.wxSwitch}>
        <input type="checkbox" checked={wind} onChange={e => onWind(e.target.checked)} />
        <span>Wind animation</span>
      </label>
      <label className={css.wxSlider} data-off={!wind}>
        <span>Wind speed</span>
        <input type="range" min={0.5} max={3} step={0.1} value={speed} disabled={!wind} onChange={e => onSpeed(Number(e.target.value))} />
        <b>{speed.toFixed(1)}×</b>
      </label>
      <div className={css.wxNote}>
        {gridError && !grid ? <span style={{ color: C.warning }}>Weather grid unavailable</span>
          : !grid ? 'Loading grid…'
          : <>Source: ECMWF model data (via Open-Meteo). ~15 km grid around Cameron Highlands, ~220 km across Malaysia and Indonesia. Updated {new Date(grid.fetchedAt).toLocaleTimeString('en-GB')}. Click the map for values at that point.</>}
      </div>
    </div>
  )
}

export function WxLegend({ variable, wind }: { variable: WxVar; wind: boolean }) {
  return (
    <>
      {variable !== 'none' && (
        <div className={css.layerKey}>
          <span>{RAMPS[variable].label} ({RAMPS[variable].unit})</span>
          <i style={{ background: legendGradient(variable) }} />
          <span className={css.ticks}>{RAMPS[variable].ticks.map((t, i, a) => <em key={i}>{t}{RAMPS[variable].lastTickPlus && i === a.length - 1 ? '+' : ''}</em>)}</span>
        </div>
      )}
      {wind && (
        <div className={css.layerKey}>
          <span>Wind, 10 m (m/s)</span>
          <i style={{ background: windGradient() }} />
          <span className={css.ends}><em>0</em><em>{WIND_LEGEND_MAX}+</em></span>
        </div>
      )}
    </>
  )
}

export function WxTimeBar({ grid, hour, onHour, playing, onPlaying }: {
  grid: WeatherGrid | null; hour: number; onHour: (h: number) => void; playing: boolean; onPlaying: (p: boolean) => void
}) {
  // plays forward one step at a time and stops at the last hour (it does not loop)
  useEffect(() => {
    if (!playing) return
    if (hour >= MAX_HOUR) { onPlaying(false); return }
    const t = setTimeout(() => onHour(Math.min(MAX_HOUR, hour + PLAY_STEP)), PLAY_MS)   // small fractional steps blend between hours
    return () => clearTimeout(t)
  }, [playing, hour, onHour, onPlaying])

  if (!grid) return null
  // while playing, the map blends smoothly but the label names the next 6 h step it is heading to
  const shown = playing ? Math.min(MAX_HOUR, MIN_HOUR + Math.ceil((hour - MIN_HOUR) / STEP - 1e-6) * STEP) : hour
  const lab = hourLabel(grid.nowTime, shown)
  return (
    <div className={css.timebar}>
      <button className={css.playBtn} aria-label={playing ? 'Pause' : 'Play'} onClick={() => {
        if (!playing && hour >= MAX_HOUR) onHour(NOW_HOUR)
        if (playing) onHour(Math.min(MAX_HOUR, MIN_HOUR + Math.round((hour - MIN_HOUR) / STEP) * STEP))   // back onto a 6 h step
        onPlaying(!playing)
      }}>
        {playing ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <div className={css.timeText}><b>{lab.main}</b><span>{lab.sub}</span></div>
      <div className={css.timeSlider}>
        <input type="range" min={MIN_HOUR} max={MAX_HOUR} step={playing ? 'any' : STEP} value={hour} aria-label="Time"
          onChange={e => { onPlaying(false); onHour(Number(e.target.value)) }} />
        <i style={{ left: `${(NOW_HOUR - MIN_HOUR) / (MAX_HOUR - MIN_HOUR) * 100}%` }} title="Now" />
      </div>
      <button className={css.nowBtn} onClick={() => { onPlaying(false); onHour(NOW_HOUR) }} disabled={hour === NOW_HOUR}>Now</button>
    </div>
  )
}
