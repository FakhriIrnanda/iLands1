'use client'
import { Minus, Plus } from 'lucide-react'
import { C, GLASS } from '@/lib/theme'
import { LAYER_ORDER, LAYER_VARS, LEAD_HOURS, legendGradientCss, validTimeLabel, formatValue, type LayerMode } from '@/lib/weatherLayers'
import type { VarKey, WeatherGrid } from '@/lib/weatherTypes'

const MONO = "'IBM Plex Mono',monospace"

export interface LayerSettings {
  visible: boolean
  collapsed: boolean
  mode: LayerMode
  variable: VarKey
  lead: number      // hours ahead; only used in forecast mode
  opacity: number   // 0..1
}
export const DEFAULT_LAYER: LayerSettings = {
  visible: true, collapsed: false, mode: 'recent', variable: 'rain', lead: 24, opacity: 0.7,
}

export default function MapLayerPanel({ s, onChange, grid, gridError, stationName, stationValue }: {
  s: LayerSettings
  onChange: (patch: Partial<LayerSettings>) => void
  grid: WeatherGrid | null
  gridError: boolean
  stationName: string | null
  stationValue: number | null
}) {
  const v = LAYER_VARS[s.variable]
  const effLead = s.mode === 'forecast' ? s.lead : 0
  const tickLabel = (t: number, i: number) => (v.lastTickPlus && i === v.ticks.length - 1 ? `${t}+` : String(t))

  const segBtn = (active: boolean): React.CSSProperties => ({
    flex: 1, padding: '6px 0', fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', cursor: 'pointer',
    fontFamily: MONO, background: active ? C.accent : 'transparent',
    color: active ? C.surfaceDeep : C.textSecondary, border: `1px solid ${active ? C.accent : C.border}`,
  })

  return (
    <div style={{ width: 236, ...GLASS, border: `1px solid ${C.border}`, boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
      <div style={{ display: 'flex', alignItems: 'center', padding: '9px 12px', borderBottom: s.collapsed ? 'none' : `1px solid ${C.border}` }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: C.textPrimary, letterSpacing: '0.04em' }}>Map Layer</span>
        <button
          onClick={() => onChange({ collapsed: !s.collapsed })}
          aria-label={s.collapsed ? 'Expand map layer panel' : 'Collapse map layer panel'}
          style={{ marginLeft: 'auto', background: C.surfaceElevated, border: `1px solid ${C.border}`, color: C.accent, width: 24, height: 22, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          {s.collapsed ? <Plus size={12} /> : <Minus size={12} />}
        </button>
      </div>

      {!s.collapsed && (
        <div style={{ padding: '10px 12px 12px' }}>
          {/* Recent vs Forecast */}
          <div style={{ display: 'flex', gap: 0, marginBottom: 10 }}>
            <button style={segBtn(s.mode === 'recent')} onClick={() => onChange({ mode: 'recent' })}>RECENT</button>
            <button style={segBtn(s.mode === 'forecast')} onClick={() => onChange({ mode: 'forecast' })}>FORECAST</button>
          </div>

          {/* Variable */}
          <div role="radiogroup" aria-label="Layer variable" style={{ marginBottom: 8 }}>
            {LAYER_ORDER.map(k => {
              const on = s.variable === k
              return (
                <div key={k} role="radio" aria-checked={on} tabIndex={0}
                  onClick={() => onChange({ variable: k })}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange({ variable: k }) } }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 2px', cursor: 'pointer' }}>
                  <span style={{ width: 13, height: 13, borderRadius: '50%', border: `2px solid ${on ? C.accent : C.textSecondary}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {on && <span style={{ width: 5, height: 5, borderRadius: '50%', background: C.accent }} />}
                  </span>
                  <span style={{ fontSize: 12, color: on ? C.textPrimary : C.textSecondary }}>
                    {LAYER_VARS[k].label}
                  </span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: C.textSecondary }}>{LAYER_VARS[k].unit}</span>
                </div>
              )
            })}
          </div>

          {/* Lead time (forecast only) */}
          {s.mode === 'forecast' && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 11, color: C.textSecondary }}>Lead time</span>
              <select value={s.lead} onChange={e => onChange({ lead: Number(e.target.value) })}
                style={{ flex: 1, background: C.surfaceDeep, color: C.textPrimary, border: `1px solid ${C.border}`, padding: '4px 6px', fontSize: 11, fontFamily: MONO }}>
                {LEAD_HOURS.map(h => <option key={h} value={h}>+{h}h</option>)}
              </select>
            </label>
          )}

          {/* Opacity */}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 11, color: C.textSecondary }}>Opacity</span>
            <input type="range" min={20} max={100} value={Math.round(s.opacity * 100)}
              onChange={e => onChange({ opacity: Number(e.target.value) / 100 })} style={{ flex: 1, accentColor: C.accent }} />
            <span style={{ fontSize: 10, fontFamily: MONO, color: C.textPrimary, width: 30, textAlign: 'right' }}>{Math.round(s.opacity * 100)}%</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" checked={s.visible} onChange={e => onChange({ visible: e.target.checked })} style={{ accentColor: C.accent }} />
            <span style={{ fontSize: 11, color: C.textSecondary }}>Show layer on map</span>
          </label>

          {/* Station grid value */}
          <div style={{ background: C.surfaceDeep, border: `1px solid ${C.border}`, padding: '8px 10px', marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: C.textSecondary, marginBottom: 2 }}>Current station value</div>
            <div style={{ fontSize: 15, fontWeight: 700, fontFamily: MONO, color: C.textPrimary }}>
              {formatValue(s.variable, stationValue)}
            </div>
            {stationName && <div style={{ fontSize: 9, color: C.textSecondary, marginTop: 2 }}>{stationName}</div>}
          </div>

          {/* Legend */}
          <div style={{ fontSize: 11, color: C.textPrimary, marginBottom: 5 }}>Legend</div>
          <div style={{ height: 12, background: legendGradientCss(), border: `1px solid ${C.border}` }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
            {v.ticks.map((t, i) => <span key={i} style={{ fontSize: 9, color: C.textSecondary, fontFamily: MONO }}>{tickLabel(t, i)}</span>)}
          </div>

          {/* Status / provenance */}
          <div style={{ fontSize: 9, color: C.textSecondary, marginTop: 8, lineHeight: 1.5 }}>
            {gridError && !grid ? <span style={{ color: C.warning }}>Weather grid unavailable</span>
              : !grid ? 'Loading grid…'
              : <>
                  {s.mode === 'recent' ? 'Recent: model analysis' : 'Forecast'} · valid {validTimeLabel(grid.nowTime, effLead)}
                  {v.kind === 'sum24' ? ' · 24 h total' : ''}
                  <br />Source: Open-Meteo (model data, not gauge readings) · updated {new Date(grid.fetchedAt).toLocaleTimeString('en-GB')}
                  <br />Map colours are interpolated from a ~15 km grid; the station value is taken at the station itself, so they can differ.
                </>}
          </div>
        </div>
      )}
    </div>
  )
}
