'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { MapContainer, TileLayer, ImageOverlay, Marker, useMap } from 'react-leaflet'
import L from 'leaflet'
import { ChevronDown, ChevronUp, Layers, Maximize2 } from 'lucide-react'
import { STATION_LIST, type StationDef } from '@/lib/stations'
import { useStationRisk } from '@/lib/useStationRisk'
import { useWeather } from '@/lib/useWeather'
import { useWeatherGrid } from '@/lib/useWeatherGrid'
import { renderOverlay, gridBounds, gridValues, sampleAt, stationPointValue, legendGradientCss, LAYER_VARS } from '@/lib/weatherLayers'
import { rainOutlook } from '@/lib/rainOutlook'
import { sortByRisk, LEVEL_WORD } from '@/lib/reportSummary'
import { RAIN_24H_MM } from '@/lib/weatherRisk'
import { SATELLITE, STREET, SATELLITE_ENABLED } from '@/lib/basemaps'
import { C, fade } from '@/lib/theme'
import type { StationRisk, StationRiskLevel } from '@/lib/stationRisk'
import type { StationRain } from '@/lib/stationCompare'
import { WeatherCharts } from '@/components/weather/WeatherPanels'
import MapLayerPanel, { DEFAULT_LAYER, type LayerSettings } from '@/components/weather/MapLayerPanel'
import ThemeToggle from '@/components/ThemeToggle'
import { RiskShape } from '@/components/RiskShape'
import SiteClock from '@/components/SiteClock'
import { demoMovement, DEMO_MOVEMENT_ENABLED, DEMO_FLAGGED_STATION } from '@/lib/demoMovement'
import { DemoSwitch, DemoSummary, DemoCharts, type MovementView } from '@/components/DemoMovement'
import css from './MapDashboard.module.css'

const LABEL_LEFT = new Set(['SAMP', 'RTTR', 'CUSV'])     // keeps neighbouring map labels apart
const PHONE_PX = 900                                      // keep in step with the media query in MapDashboard.module.css
const LEVELS: StationRiskLevel[] = ['HIGH', 'MEDIUM', 'LOW']

// Placeholder guidance per level. Needs sign-off from the geotechnical / field team before real use.
const ACTION: Record<StationRiskLevel, string> = {
  HIGH: 'Inspect slopes and drainage near this station, and keep watching rainfall.',
  MEDIUM: 'Check drainage and review rainfall again later today.',
  LOW: 'Continue routine monitoring.',
}

const utc = (iso: string) => new Date(iso.slice(0, 10) + 'T00:00:00Z')
const dayText = (v: string, withYear = false) => /^\d{4}-/.test(v)
  ? utc(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' })
  : v
const show = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? '—' : v.toFixed(digits))

const shapeSvg = (level: StationRiskLevel | null) => {
  const path = level === 'HIGH' ? '<path d="M8 1 15.5 14.5H.5Z"/>' : level === 'MEDIUM' ? '<path d="M8 .8 15.2 8 8 15.2.8 8Z"/>'
    : level === 'LOW' ? '<circle cx="8" cy="8" r="6.5"/>' : '<path d="M3 7h10v2H3z"/>'      // dash = no level
  return `<svg viewBox="0 0 16 16" aria-hidden="true">${path}</svg>`
}

function stationIcon(s: StationDef, level: StationRiskLevel | null, selected: boolean) {
  return L.divIcon({
    className: [css.pin, css[level ?? 'NONE'], selected ? css.selected : '', LABEL_LEFT.has(s.id) ? css.left : ''].join(' '),
    iconSize: [0, 0],
    html: `<div class="${css.pinWrap}"><span class="${css.dot}">${shapeSvg(level)}</span><span class="${css.pinName}">${s.name}</span></div>`,
  })
}

const FOCUS_ZOOM = 14          // close enough to separate neighbouring stations
// One copy of the world only: no endless sideways looping. At MIN_ZOOM the world is 2048 px wide, enough to fill the screen
const WORLD_BOUNDS: [[number, number], [number, number]] = [[-85.0511, -180], [85.0511, 180]]
const MIN_ZOOM = 3
interface Focus { id: string | null; request: number }   // id null = all stations. `request` changes on every click, so clicking again re-centres

/** Space the floating panels take up on a wide screen, so the map can aim at the part left free. */
const panelPadding = (dockHeight: number) => window.innerWidth > PHONE_PX
  ? { left: 420, top: 100, right: 490, bottom: dockHeight + 50 }
  : { left: 40, top: 60, right: 40, bottom: 60 }

/** Shows all stations, or flies to the station the user picked. */
function MapCamera({ dockHeight, focus }: { dockHeight: number; focus: Focus | null }) {
  const map = useMap()
  const lastRequest = useRef(0)
  useEffect(() => {
    const aim = (animate: boolean) => {
      map.invalidateSize()
      const pad = panelPadding(dockHeight)
      const station = focus ? STATION_LIST.find(s => s.id === focus.id) : undefined
      const smooth = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (!station) {
        const bounds = L.latLngBounds(STATION_LIST.map(s => [s.lat, s.lon] as [number, number]))
        const options = { paddingTopLeft: [pad.left, pad.top] as [number, number], paddingBottomRight: [pad.right, pad.bottom] as [number, number] }
        if (smooth) map.flyToBounds(bounds, { ...options, duration: 0.9 })
        else map.fitBounds(bounds, { ...options, animate: false })
        return
      }
      const zoom = Math.max(map.getZoom(), FOCUS_ZOOM)           // never zoom out if the user is already closer
      // move the map centre so the station lands in the middle of the free area, not under a panel
      const point = map.project([station.lat, station.lon], zoom).subtract([(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2])
      const centre = map.unproject(point, zoom)
      if (smooth) map.flyTo(centre, zoom, { duration: 1.1 })
      else map.setView(centre, zoom, { animate: false })
    }
    const request = focus?.request ?? 0
    const isNewRequest = request !== lastRequest.current      // includes going back to all stations
    lastRequest.current = request
    aim(isNewRequest)                     // animate only for a click; panel or window resizes just re-aim
    const onResize = () => aim(false)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [map, dockHeight, focus])
  return null
}

function Tag({ level }: { level: StationRiskLevel | null }) {
  return level
    ? <span className={`${css.tag} ${css[level]}`}><RiskShape level={level} />{LEVEL_WORD[level]}</span>
    : <span className={`${css.tag} ${css.NONE}`}>No level</span>
}

function Cell({ label, value, unit, wide }: { label: string; value: string; unit: string; wide?: boolean }) {
  return <div className={wide ? css.wide : undefined}><span>{label}</span><b>{value}</b> {unit}</div>
}

export default function MapDashboard() {
  const { riskMap, error: riskError, updatedAt } = useStationRisk()      // weather risk, same source as the other pages
  const [rain, setRain] = useState<Record<string, StationRain> | null>(null)
  const [rainError, setRainError] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  const requests = useRef(0)
  const pick = useCallback((id: string) => { setPicked(id); setFocus({ id, request: ++requests.current }) }, [])
  // a new request even when no station was picked, so the button also resets a map that was only dragged or zoomed
  const showAll = () => setFocus({ id: null, request: ++requests.current })
  const [drawer, setDrawer] = useState<'weather' | 'movement' | null>(null)
  const [movementView, setMovementView] = useState<MovementView>(DEMO_MOVEMENT_ENABLED ? 'live' : 'off')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t) }, [])
  const [layerOpen, setLayerOpen] = useState(false)
  const [base, setBase] = useState<'satellite' | 'street'>(SATELLITE_ENABLED ? 'satellite' : 'street')
  const [layer, setLayer] = useState<LayerSettings>({ ...DEFAULT_LAYER, opacity: 0.55 })
  const [dockHeight, setDockHeight] = useState(110)
  const dockRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let cancelled = false
    const load = () => fetch('/api/station-compare')
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(d => { if (!cancelled) { setRain(d.stations); setRainError(false) } })
      .catch(() => { if (!cancelled) setRainError(true) })
    load()
    const timer = setInterval(load, 10 * 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])

  useEffect(() => {
    const el = dockRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setDockHeight(el.offsetHeight))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const answered = updatedAt !== null
  const levelOf = useCallback((id: string): StationRiskLevel | null => riskMap[id]?.level ?? null, [riskMap])
  const ordered = sortByRisk(STATION_LIST.map(s => ({
    id: s.id, name: s.name, risk: (riskMap[s.id] ?? null) as StationRisk | null, rain: null,
    movement: { start: '', end: '', avgHVel: 0, prevAvgHVel: null, anomalyDays: 0 },
  }))).map(r => STATION_LIST.find(s => s.id === r.id)!)
  // Until the user picks one, follow the station with the highest weather risk
  const selected = STATION_LIST.find(s => s.id === picked) ?? ordered[0]
  const risk = riskMap[selected.id]
  const level = risk?.level ?? null
  const noRisk = answered || riskError ? 'Weather risk unavailable' : 'Loading weather risk…'
  const info = rain?.[selected.id]

  const { data: wx, error: wxError, loading: wxLoading } = useWeather(selected.id)
  const outlook = wx ? rainOutlook(wx.forecast) : null

  // Map layer (weather grid overlay)
  const { grid, error: gridError } = useWeatherGrid()
  const lead = layer.mode === 'forecast' ? layer.lead : 0
  const overlay = useMemo(() => (grid && layer.visible ? renderOverlay(grid, layer.variable, lead) : null), [grid, layer.visible, layer.variable, lead])
  const layerValue = useMemo(() => {
    const exact = stationPointValue(wx, layer.variable, lead)
    if (exact != null) return exact
    return grid ? sampleAt(grid, gridValues(grid, layer.variable, lead), selected.lat, selected.lon) : null
  }, [wx, grid, selected, layer.variable, lead])

  const icons = useMemo(() => Object.fromEntries(STATION_LIST.map(s => [s.id, stationIcon(s, levelOf(s.id), s.id === selected.id)])), [levelOf, selected.id])

  const nextDays = risk?.next ?? []
  const dayMax = Math.max(1, ...nextDays.map(d => d.rainDay ?? 0))
  const sparkMax = Math.max(1, ...Object.values(rain ?? {}).flatMap(r => r.daily.map(d => d.rain)))
  const without = STATION_LIST.filter(s => !levelOf(s.id)).length
  const movementAsOf = info?.movementEnd ? dayText(info.movementEnd, true) : null
  const movement = !info
    ? { title: rainError ? 'Ground movement data unavailable' : 'Loading…', text: '' }
    : !movementAsOf
      ? { title: 'No ground movement data', text: 'Nothing to compare with the weather risk.' }
      : info.movementIsRecent
        ? { title: 'Not combined yet', text: `Records exist to ${movementAsOf}, but the rule for comparing them with the weather risk has not been set.` }
        : { title: 'Cannot be assessed', text: `No live data. Latest record ${movementAsOf}. This does not mean the slope is stable.` }

  // made-up preview data (never part of the weather risk); null when switched off or in a deployed build
  const demoMode = DEMO_MOVEMENT_ENABLED && movementView !== 'off' ? movementView : null
  const demo = useMemo(() => (demoMode ? demoMovement(selected.id, demoMode, now) : null), [demoMode, selected.id, now])

  return (
    <div className={css.app} style={{ '--dock': `${dockHeight}px` } as React.CSSProperties}>
      <header className={css.top}>
        <span className={css.brand}>MyLandslide</span>
        <div className={css.counts} aria-label="Stations by weather risk">
          {!answered ? <span className={`${css.tag} ${css.NONE}`}>{riskError ? 'Weather risk unavailable' : 'Loading weather risk…'}</span> : (
            <>
              {LEVELS.map(l => <span key={l} className={`${css.tag} ${css[l]}`}><RiskShape level={l} />{STATION_LIST.filter(s => levelOf(s.id) === l).length} {LEVEL_WORD[l]}</span>)}
              {without > 0 && <span className={`${css.tag} ${css.NONE}`}>{without} no level</span>}
            </>
          )}
        </div>
        {riskError && answered && <span className={css.warn}>Latest refresh failed</span>}
        <SiteClock />
        <nav className={css.nav} aria-label="Main">
          <Link href="/multisource">AI ANALYSIS</Link>
          <Link href="/report">REPORTS</Link>
          <Link href="/alerts">ALERTS</Link>
          <ThemeToggle />
        </nav>
      </header>

      <aside className={css.list}>
        <h2>Stations by weather risk</h2>
        <div className={css.stations}>
          {ordered.map(s => {
            const r = rain?.[s.id]
            return (
              <button key={s.id} className={css.station} aria-pressed={s.id === selected.id} onClick={() => pick(s.id)}>
                <span className={css.row}><b>{s.name}</b><Tag level={levelOf(s.id)} /></span>
                {demoMode && s.id === DEMO_FLAGGED_STATION && (
                  <span className={`${css.badge} ${demoMode === 'interrupted' ? css.cutText : ''}`}>
                    {demoMode === 'interrupted' ? 'Demo: movement data gap' : 'Demo: movement rise'}
                  </span>
                )}
                <span className={css.foot}>
                  <span><strong>{show(r?.next24)} mm</strong>forecast, next 24 h</span>
                  <span className={css.spark} title={r?.last7 == null ? 'Rain data unavailable' : `Daily rain, last 7 days: ${r.last7} mm in total`}>
                    {r?.daily.map(d => <i key={d.date} style={{ height: `${(d.rain / sparkMax) * 100}%` }} />)}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        {rainError && <p className={css.listNote}>Rain figures could not be loaded.</p>}
      </aside>

      <main className={css.map}>
        <MapContainer center={[4.5, 101.375]} zoom={11} zoomSnap={0.25} zoomControl={false}
          minZoom={MIN_ZOOM} maxBounds={WORLD_BOUNDS} maxBoundsViscosity={1} style={{ position: 'absolute', inset: 0 }}>
          {base === 'satellite' && SATELLITE_ENABLED
            ? <TileLayer key="satellite" noWrap url={SATELLITE.url} maxZoom={SATELLITE.maxZoom} attribution={SATELLITE.attribution} />
            : <TileLayer key="street" noWrap url={STREET.url} maxZoom={STREET.maxZoom} attribution={STREET.attribution} />}
          {grid && overlay && <ImageOverlay url={overlay} bounds={gridBounds(grid)} opacity={layer.opacity} zIndex={300} />}
          {STATION_LIST.map(s => (
            <Marker key={s.id} position={[s.lat, s.lon]} icon={icons[s.id]} title={`${s.name}, ${levelOf(s.id) ? `${LEVEL_WORD[levelOf(s.id)!]} weather risk` : 'no risk level'}`}
              zIndexOffset={s.id === selected.id ? 1000 : 0} eventHandlers={{ click: () => pick(s.id), keypress: () => pick(s.id) }} />
          ))}
          <MapCamera dockHeight={dockHeight} focus={focus} />
        </MapContainer>
      </main>

      <div className={css.tools}>
        <button className={css.layerButton} aria-expanded={layerOpen} onClick={() => setLayerOpen(o => !o)}>
          <Layers size={12} /> MAP LAYER {layerOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
        <button className={css.allButton} onClick={showAll}><Maximize2 size={12} /> SHOW ALL STATIONS</button>
        {layerOpen && (
          <div className={css.layerMenu}>
            {SATELLITE_ENABLED && (
              <div className={css.baseBox}>
                <span>Base map</span>
                <div className={css.seg}>
                  <button aria-pressed={base === 'satellite'} onClick={() => setBase('satellite')}>SATELLITE</button>
                  <button aria-pressed={base === 'street'} onClick={() => setBase('street')}>STREET MAP</button>
                </div>
              </div>
            )}
            <MapLayerPanel s={layer} onChange={p => setLayer(prev => ({ ...prev, ...p }))}
              grid={grid} gridError={gridError} stationName={selected.name} stationValue={layerValue} />
          </div>
        )}
      </div>

      <div className={css.legend}>
        <div className={css.keys}>{LEVELS.map(l => <span key={l} className={`${css.key} ${css[l]}`}><RiskShape level={l} />{LEVEL_WORD[l]} risk</span>)}</div>
        {layer.visible && (
          <div className={css.layerKey}>
            <span>{LAYER_VARS[layer.variable].label}{layer.mode === 'forecast' ? `, +${layer.lead} h forecast` : layer.variable === 'rain' ? ', last 24 h' : ', now'} ({LAYER_VARS[layer.variable].unit})</span>
            <i style={{ background: legendGradientCss(layer.variable) }} />
            <span className={css.ends}><em>{LAYER_VARS[layer.variable].ticks[0]}</em><em>{LAYER_VARS[layer.variable].ticks.slice(-1)[0]}{LAYER_VARS[layer.variable].lastTickPlus ? '+' : ''}</em></span>
          </div>
        )}
        {gridError && !grid && <span className={css.warn}>Weather layer unavailable</span>}
      </div>

      <aside className={css.side} aria-live="polite">
        <div className={`${css.verdict} ${css[level ?? 'NONE']}`}>
          <h1>{selected.name}</h1>
          <div className={css.level}>{level && <RiskShape level={level} />}<span>{level ? `${LEVEL_WORD[level]} weather risk` : noRisk}</span></div>
          <p>
            {!level ? (answered || riskError ? 'No level can be shown. Do not read this as low risk.' : 'This can take a moment.')
              : risk!.basis === 'risk model' ? 'Today, from the experimental weather model.'
              : `Today, from the backup rain rule (${RAIN_24H_MM.medium} mm medium, ${RAIN_24H_MM.high} mm high in 24 hours).`}
          </p>
          <Link className={css.open} href={`/station/${selected.id}`}>OPEN STATION DETAIL →</Link>
        </div>
        <section className={css.block}>
          <h2>What to do</h2>
          <strong>{level ? ACTION[level] : 'No recommendation without a weather risk level. Follow your site procedure.'}</strong>
        </section>
        <section className={css.block}>
          <div className={css.blockHead}>
            <h2>Ground movement</h2>
            {DEMO_MOVEMENT_ENABLED && <DemoSwitch view={movementView} onChange={setMovementView} />}
          </div>
          {demo && demoMode ? (
            <>
              <span className={css.demoTag}>DEMO DATA, NOT A MEASUREMENT</span>
              <DemoSummary series={demo} mode={demoMode} />
              <p className={css.realNote}>Real records: {movement.title.toLowerCase()}.{movementAsOf ? ` Latest ${movementAsOf}.` : ''}</p>
            </>
          ) : (
            <>
              <strong>{movement.title}</strong>
              <p>{movement.text}</p>
            </>
          )}
        </section>
        <section className={css.block}>
          <h2>Current conditions</h2>
          {wx?.current ? (
            <>
              <div className={css.cells}>
                <Cell wide label="Rain now" value={show(wx.current.rain)} unit="mm/h" />
                <Cell label="Temperature" value={show(wx.current.temp)} unit="°C" />
                <Cell label="Humidity" value={show(wx.current.rh, 0)} unit="%" />
                <Cell label="Wind" value={show(wx.current.wind)} unit="m/s" />
                <Cell label="Visibility" value={show(wx.current.vis)} unit="km" />
              </div>
              <p>Open-Meteo model data, not a sensor at the site. Fetched {new Date(wx.fetchedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.{wxError ? ' The latest refresh failed.' : ''}</p>
            </>
          ) : <p>{wxError ? 'Current conditions are unavailable.' : 'Loading…'}</p>}
        </section>
        <section className={css.block}>
          <h2>Rain ahead</h2>
          {outlook ? (
            <div className={css.cells}>
              <Cell wide label="Next 24 hours" value={show(outlook.next24.total)} unit="mm" />
              <Cell wide label="Heaviest hour in 72 h" value={outlook.peak ? outlook.peak.rain.toFixed(1) : '—'}
                unit={outlook.peak ? `mm/h, ${dayText(outlook.peak.t)}, ${outlook.peak.t.slice(11, 16)}` : outlook.missing ? 'data missing' : 'no rain forecast'} />
            </div>
          ) : <p>{wxError ? 'Forecast unavailable.' : 'Loading…'}</p>}
        </section>
      </aside>

      <section className={css.bottom} ref={dockRef}>
        {drawer === 'weather' && (
          <div className={css.drawer}><WeatherCharts wx={wx} loading={wxLoading} error={wxError} columns="repeat(auto-fit, minmax(min(300px, 100%), 1fr))" height={128} flush /></div>
        )}
        {drawer === 'movement' && (
          <div className={css.drawer}>
            {demo ? <DemoCharts stationName={selected.name} series={demo} /> : (
              <div className={css.noMovement}>
                <b>No live deformation data for {selected.name}</b>
                <span>The chart will appear here once a live feed is connected.{movementAsOf ? ` Recorded data to ${movementAsOf} is on the station page.` : ''}</span>
                <Link href={`/station/${selected.id}`}>Open station page</Link>
              </div>
            )}
          </div>
        )}
        <div className={css.strip}>
          <div className={css.stripTitle}>{selected.name}<small>Weather risk and daily rain</small></div>
          <div className={css.days}>
            {nextDays.length === 0 ? <p>{noRisk}</p> : nextDays.map((d, i) => (
              <div key={d.date} className={`${css.day} ${css[d.level ?? 'NONE']}`}>
                <i style={{ height: `${((d.rainDay ?? 0) / dayMax) * 100}%` }} />
                <div><span>{i === 0 ? 'Today' : dayText(d.date)}</span><b>{show(d.rainDay)} mm</b></div>
                <em>{d.level && <RiskShape level={d.level} />}{d.level ? LEVEL_WORD[d.level] : 'No level'}</em>
              </div>
            ))}
          </div>
          <div className={css.drawerButtons}>
            <button aria-expanded={drawer === 'weather'} onClick={() => setDrawer(v => v === 'weather' ? null : 'weather')}>WEATHER CHARTS {drawer === 'weather' ? '▾' : '▴'}</button>
            <button aria-expanded={drawer === 'movement'} onClick={() => setDrawer(v => v === 'movement' ? null : 'movement')}>DEFORMATION CHART {drawer === 'movement' ? '▾' : '▴'}</button>
          </div>
        </div>
      </section>
    </div>
  )
}
