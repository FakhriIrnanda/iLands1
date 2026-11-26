'use client'
import { useEffect, useState, useRef, useMemo, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { MapContainer, TileLayer, ImageOverlay, useMap } from 'react-leaflet'
import L from 'leaflet'
import { Satellite, FileText, Brain, Radio, AlertTriangle,Bell, ChevronUp, ChevronDown, CloudRain } from 'lucide-react'
import { C, GLASS } from '@/lib/theme'
import { useWeather } from '@/lib/useWeather'
import { useWeatherRf } from '@/lib/useWeatherRf'
import { WeatherCharts, FiveDayRisk, IntegratedWarning } from '@/components/weather/WeatherPanels'
import MapLayerPanel, { DEFAULT_LAYER, type LayerSettings } from '@/components/weather/MapLayerPanel'
import { useWeatherGrid } from '@/lib/useWeatherGrid'
import type { WxRisk } from '@/lib/weatherRisk'
import { useLiveData } from '@/lib/LiveDataContext'
import { useStationRisk } from '@/lib/useStationRisk'
import type { StationRisk } from '@/lib/stationRisk'
import { renderOverlay, gridBounds, gridValues, sampleAt, stationPointValue } from '@/lib/weatherLayers'
// ─── Types ───────────────────────────────────────────────────────────────────
interface StationMeta {
  id: string; name: string; location: string
  lat: number; lon: number
  riskLevel: 'LOW'|'MEDIUM'|'HIGH'
  riskScore: number; latestDate: string; totalRecords: number
  latestE: number; latestN: number; latestU: number
  latestHVel: number|null; anomalyToday: boolean
}
interface LiveData {
  station: string; phase: string
  current: { e:number; n:number; u:number; risk:string; score:number; anomaly:string; h_vel:number|null; e_vel:number|null }
}

// Design tokens (MyLandslide Proposal §6.1) now live in lib/theme.ts

// Station risk is the weather risk: LOW / MEDIUM / HIGH (UNKNOWN = no answer yet).
function riskColor(r: string) {
  if (r === 'HIGH')   return C.critical
  if (r === 'MEDIUM') return C.warning
  if (r === 'LOW')    return C.normal
  return C.textSecondary
}
function riskLabel(r: string) {
  if (r === 'HIGH' || r === 'MEDIUM' || r === 'LOW') return r
  return 'NO DATA'
}
function riskBg(r: string) {
  if (r === 'HIGH')   return 'rgba(216,57,44,0.15)'
  if (r === 'MEDIUM') return 'rgba(227,106,44,0.15)'
  if (r === 'LOW')    return 'rgba(31,168,106,0.12)'
  return 'rgba(107,143,175,0.12)'
}

// ─── Map Markers ─────────────────────────────────────────────────────────────
function createStationIcon(name: string, risk: string, anomaly: boolean, isPulsing: boolean) {
  const col = riskColor(risk)
  const lbl = riskLabel(risk)
  const pulse = isPulsing ? `
    <div style="position:absolute;inset:-6px;border-radius:50%;border:1.5px solid ${col};opacity:0;animation:ripple 2.5s ease-out infinite;"></div>
    <div style="position:absolute;inset:-12px;border-radius:50%;border:1px solid ${col};opacity:0;animation:ripple 2.5s ease-out 0.8s infinite;"></div>
  ` : ''
  const html = `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;pointer-events:none">
      <div style="background:${C.surfaceElevated};border:1px solid ${col}44;border-left:3px solid ${col};padding:3px 8px 3px 7px;font-size:9.5px;font-weight:700;color:${C.textPrimary};white-space:nowrap;letter-spacing:0.04em;display:flex;align-items:center;gap:5px;margin-bottom:4px;font-family:'IBM Plex Mono',monospace">
        ${name}
        ${anomaly ? `<span style="background:${C.warning}22;color:${C.warning};font-size:8px;padding:1px 4px;letter-spacing:0.05em">⚠ ANOMALY</span>` : ''}
      </div>
      <div style="position:relative;width:12px;height:12px">
        ${pulse}
        <div style="width:12px;height:12px;border-radius:50%;background:${col};border:2px solid ${C.surface};box-shadow:0 0 8px ${col}66;position:relative;z-index:1"></div>
      </div>
    </div>`
  return L.divIcon({ html, className:'', iconSize:[130,42], iconAnchor:[65,42], popupAnchor:[0,-42] })
}

// ─── Map + Markers Controller ─────────────────────────────────────────────────
function MapController({ stations, riskMap, onNavigate, onSelect, selectedId }: {
  stations: StationMeta[]
  riskMap: Record<string, StationRisk>
  onNavigate: (id: string) => void
  onSelect: (id: string) => void
  selectedId: string | null
}) {
  const map = useMap()
  const groupRef = useRef<any>(null)

  useEffect(() => {
    if (!stations.length) return
    if (groupRef.current) { map.removeLayer(groupRef.current); groupRef.current = null }

    import('leaflet.markercluster').then(() => {
      const group = (L as any).markerClusterGroup({
        maxClusterRadius: 50,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        iconCreateFunction: (cluster: any) => {
          const markers = cluster.getAllChildMarkers()
          const hasHigh = markers.some((m: any) => m.options.riskData === 'HIGH')
          const hasMed  = markers.some((m: any) => m.options.riskData === 'MEDIUM')
          const col     = hasHigh ? C.critical : hasMed ? C.warning : C.normal
          return L.divIcon({
            html: `<div style="background:${C.surfaceElevated};border:2px solid ${col};color:${col};width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;font-family:'IBM Plex Mono',monospace">${cluster.getChildCount()}</div>`,
            className: '', iconSize: [36,36], iconAnchor: [18,18],
          })
        }
      })

      stations.forEach(s => {
        const info     = riskMap[s.id]
        const risk     = info?.level ?? 'UNKNOWN'
        const anomaly  = false
        const isPulsing = risk === 'HIGH'
        const icon     = createStationIcon(s.name, risk, anomaly, isPulsing)
        const marker   = L.marker([s.lat, s.lon], { icon, riskData: risk } as any)

        // Popup
        const el = document.createElement('div')
        el.style.cssText = `background:${C.surface};border:1px solid ${C.border};min-width:200px;font-family:'IBM Plex Sans',sans-serif`
        const col = riskColor(risk)
        const lbl = riskLabel(risk)
        el.innerHTML = `
          <div style="border-left:3px solid ${col};padding:10px 12px 8px 12px">
            <div style="font-size:11px;font-weight:700;color:${C.textPrimary};letter-spacing:0.05em;margin-bottom:2px">${s.name}</div>
            <div style="font-size:10px;color:${C.textSecondary};margin-bottom:8px">${s.location}</div>
            <div style="display:flex;gap:5px;align-items:center;margin-bottom:8px">
              <span style="background:${riskBg(risk)};color:${col};border:1px solid ${col}44;padding:2px 8px;font-size:9px;font-weight:700;letter-spacing:0.1em;font-family:'IBM Plex Mono',monospace">${lbl}</span>
              ${anomaly ? `<span style="background:${C.warning}22;color:${C.warning};border:1px solid ${C.warning}44;padding:2px 8px;font-size:9px;font-weight:700;letter-spacing:0.1em;font-family:'IBM Plex Mono',monospace">⚠ ANOMALY</span>` : ''}
            </div>
${info ? `<div style="font-size:10px;font-family:'IBM Plex Mono',monospace;color:${C.textSecondary};margin-bottom:8px;padding:6px 0;border-top:1px solid ${C.border}">
              Rain today <span style="color:${C.textPrimary}">${info.rainDay != null ? info.rainDay.toFixed(1) : '—'} mm</span>${info.score != null ? ` · score ${info.score.toFixed(2)}` : ''}
            </div>` : ''}
          </div>`
        const btn = document.createElement('button')
        btn.textContent = 'Open Site Detail →'
        btn.style.cssText = `width:100%;background:${C.accent};color:${C.surfaceDeep};border:none;padding:7px 0;font-size:10px;font-weight:700;cursor:pointer;letter-spacing:0.08em;font-family:'IBM Plex Mono',monospace`
        btn.onclick = () => onNavigate(s.id)
        el.appendChild(btn)
        marker.bindPopup(el, { className:'mylandslide-popup' })

        marker.on('click', () => onSelect(s.id))
        group.addLayer(marker)
      })

      map.addLayer(group)
      groupRef.current = group
    })

    return () => { if (groupRef.current) { map.removeLayer(groupRef.current); groupRef.current = null } }
  }, [stations, riskMap, map])

  // Pan the map to a station when it is selected (card click or marker click).
  // Zoom is kept if the user is already closer than 14, and 14 is enough to split the nearby markers.
  const stationsRef = useRef(stations)
  stationsRef.current = stations
  const firstSelection = useRef(true)
  useEffect(() => {
    if (!selectedId) return
    if (firstSelection.current) { firstSelection.current = false; return }   // keep the initial view on load
    const s = stationsRef.current.find(x => x.id === selectedId)
    if (!s) return
    map.flyTo([s.lat, s.lon], Math.max(map.getZoom(), 14), { duration: 0.8 })
  }, [selectedId, map])

  return null
}

// ─── Sparkline ───────────────────────────────────────────────────────────────
function Sparkline({ values, color }: { values: number[], color: string }) {
  if (!values.length) return <div style={{ width:60, height:20 }}/>
  const min = Math.min(...values), max = Math.max(...values)
  const range = max - min || 1
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 58
    const y = 18 - ((v - min) / range) * 16
    return `${x},${y}`
  }).join(' ')
  return (
    <svg width={60} height={20} style={{ overflow:'visible' }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round"/>
    </svg>
  )
}

// ─── Priority Alert Card ──────────────────────────────────────────────────────
// Every card has the same height so the list can show exactly QUEUE_VISIBLE cards and scroll for the rest.
const QUEUE_CARD_H = 92
const QUEUE_VISIBLE = 4
function AlertCard({ s, info, selected, onClick }: {
  s: StationMeta, info: StationRisk|undefined, selected: boolean, onClick: () => void
}) {
  const risk = info?.level ?? 'UNKNOWN'
  const col  = riskColor(risk)
  const lbl  = riskLabel(risk)

  let reason = 'Weather risk is not available right now.'
  if (risk === 'HIGH')        reason = 'Weather conditions resemble past landslide days. Check slopes and drainage.'
  else if (risk === 'MEDIUM') reason = 'Rain is building up. Keep monitoring the next updates.'
  else if (risk === 'LOW')    reason = 'Weather risk is low. No escalating rain expected today.'

  return (
    <div onClick={onClick} style={{
      borderLeft: `3px solid ${selected ? col : C.border}`,
      background: selected ? `${col}22` : 'transparent',
      padding: '8px 12px',
      cursor: 'pointer',
      borderBottom: `1px solid ${C.border}`,
      transition: 'background 0.15s',
      height: QUEUE_CARD_H, boxSizing: 'border-box',
      display: 'flex', flexDirection: 'column', justifyContent: 'center',
    }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:5 }}>
        <span style={{ fontSize:11, fontWeight:700, color:C.textPrimary, letterSpacing:'0.03em' }}>{s.name}</span>
        <span style={{
          fontSize:8, fontWeight:700, letterSpacing:'0.12em',
          fontFamily:"'IBM Plex Mono',monospace",
          color: col, background: riskBg(risk),
          border: `1px solid ${col}44`,
          padding: '2px 6px',
        }}>{lbl}</span>
      </div>
      <div style={{ fontSize:9.5, color:C.textSecondary, lineHeight:1.5, marginBottom:6, display:'-webkit-box', WebkitLineClamp:2, WebkitBoxOrient:'vertical', overflow:'hidden' }}>{reason}</div>
      <div style={{ display:'flex', alignItems:'center', gap:8 }}>
        <span style={{ fontSize:9, fontFamily:"'IBM Plex Mono',monospace", color:C.textMono }}>
          {info ? `${info.rainDay != null ? info.rainDay.toFixed(1) : '—'} mm today` : '—'}
          {info?.score != null ? ` · score ${info.score.toFixed(2)}` : ''}
        </span>
        {info?.basis === 'rain rule' && <span style={{ fontSize:8, color:C.warning, letterSpacing:'0.08em', fontFamily:"'IBM Plex Mono',monospace" }}>RAIN RULE</span>}
      </div>
    </div>
  )
}

// ─── Main Command Center ──────────────────────────────────────────────────────
export default function MapDashboard() {
  const router  = useRouter()
  const [stations, setStations] = useState<StationMeta[]>([])
  const { riskMap } = useStationRisk()   // weather risk (LOW / MEDIUM / HIGH) per station
  const { liveMap } = useLiveData()      // shared live GNSS readings (only used for the Deformation risk box)
  const riskOf = (id: string) => riskMap[id]?.level ?? 'UNKNOWN'
  const [serverTime, setServerTime] = useState(new Date())
  const [selectedId, setSelectedId] = useState<string|null>(null)
  const [aiVerdict, setAiVerdict]   = useState<string>('')
  const [aiLoading, setAiLoading]   = useState(false)
  const [acknowledgedMap, setAcknowledgedMap] = useState<Record<string,string>>({})
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // Sort stations by weather risk for the queue (highest first, then by model score)
  const RISK_ORDER: Record<string, number> = { HIGH:0, MEDIUM:1, LOW:2, UNKNOWN:3 }
  const sortedStations = [...stations].sort((a, b) => {
    const d = (RISK_ORDER[riskOf(a.id)] ?? 3) - (RISK_ORDER[riskOf(b.id)] ?? 3)
    return d !== 0 ? d : (riskMap[b.id]?.score ?? 0) - (riskMap[a.id]?.score ?? 0)
  })

  const selectedStation = stations.find(s => s.id === selectedId) ?? sortedStations[0] ?? null
  const selectedRisk    = selectedStation ? riskOf(selectedStation.id) : 'UNKNOWN'
  const selectedCol     = riskColor(selectedRisk)

  // Weather for the selected site
  const { data: wx, error: wxError, loading: wxLoading } = useWeather(selectedStation?.id ?? null)
  const wxState = { wx, error: wxError, loading: wxLoading }
  const { data: rfData } = useWeatherRf(selectedStation?.id ?? null)

  // Map Layer (weather grid overlay)
  const { grid, error: gridError } = useWeatherGrid()
  const [layer, setLayer] = useState<LayerSettings>(DEFAULT_LAYER)
  const patchLayer = (p: Partial<LayerSettings>) => setLayer(prev => ({ ...prev, ...p }))
  const effLead = layer.mode === 'forecast' ? layer.lead : 0
  const overlayUrl = useMemo(
    () => (grid && layer.visible ? renderOverlay(grid, layer.variable, effLead) : null),
    [grid, layer.visible, layer.variable, effLead]
  )
  // Panel readout: exact point value for the station; fall back to the interpolated grid
  // value only while the per-station feed is unavailable.
  const stationLayerValue = useMemo(() => {
    const exact = stationPointValue(wx, layer.variable, effLead)
    if (exact != null) return exact
    if (!grid || !selectedStation) return null
    return sampleAt(grid, gridValues(grid, layer.variable, effLead), selectedStation.lat, selectedStation.lon)
  }, [wx, grid, selectedStation, layer.variable, effLead])
  // Desktop bottom dock: collapsible drawers. dockH lifts the map's bottom-right corner (attribution) above the dock.
  const [chartsOpen, setChartsOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockH, setDockH] = useState(0)
  useEffect(() => {
    const el = dockRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setDockH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [isMobile])

  // Deformation risk of the selected station (kept visible in Integrated Warning), normalised to LOW/MEDIUM/HIGH
  const liveRisk = selectedStation ? (liveMap[selectedStation.id]?.current?.risk ?? selectedStation.riskLevel) : null
  const deformRisk: WxRisk | null = !selectedStation ? null
    : (liveRisk === 'HIGH' || liveRisk === 'CRITICAL') ? 'HIGH'
    : (liveRisk === 'MEDIUM' || liveRisk === 'WARNING') ? 'MEDIUM'
    : 'LOW'

  // Network-wide counts (status ribbon): number of stations per weather risk level
  const counts = {
    online: stations.length,
    high  : stations.filter(s => riskOf(s.id) === 'HIGH').length,
    medium: stations.filter(s => riskOf(s.id) === 'MEDIUM').length,
    low   : stations.filter(s => riskOf(s.id) === 'LOW').length,
  }

  // Fetch stations
  useEffect(() => {
    fetch('/api/stations').then(r=>r.json()).then(d => {
      setStations(d.stations)
      setSelectedId(d.stations[0]?.id ?? null)
    })
    const t = setInterval(() => setServerTime(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // Auto-select highest-risk station
  useEffect(() => {
    if (sortedStations.length && !selectedId) setSelectedId(sortedStations[0].id)
  }, [sortedStations])

  // AI verdict for selected station (§3.1 Detail Strip / §5.2 format)
  useEffect(() => {
    if (!selectedStation) return
    const live = liveMap[selectedStation.id]
    const risk = live?.current?.risk ?? selectedStation.riskLevel
    const hvel = live?.current?.h_vel ?? selectedStation.latestHVel ?? 0
    const anomaly = live?.current?.anomaly === 'YES'

    setAiLoading(true)
    const prompt = `You are the AI engine of MyLandslide, an operational landslide monitoring system for Cameron Highlands, Malaysia.
Produce a single AI assessment following EXACTLY this five-field format (§5.2):

HEADLINE: [One sentence, ≤18 words, plain language — no GNSS jargon]
RISK CLASS: [NORMAL | WATCH | WARNING | CRITICAL]
CONFIDENCE: [e.g. 82%]
REASONING:
• [Input 1] — [contribution %]
• [Input 2] — [contribution %]
• [Input 3] — [contribution %]
RECOMMENDED ACTION: [One sentence starting with imperative verb]

Site: ${selectedStation.name} (${selectedStation.location})
Current risk: ${risk} | Movement rate: ${Math.abs(hvel).toFixed(2)} mm/day | Anomaly: ${anomaly ? 'YES' : 'NO'}
GNSS displacement E=${live?.current?.e?.toFixed(1)??'—'} N=${live?.current?.n?.toFixed(1)??'—'} U=${live?.current?.u?.toFixed(1)??'—'} mm

Respond with ONLY the five fields above. No preamble, no markdown.`

    fetch('/api/predict', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        stationId: selectedStation.id,
        prompt,
        liveData: {
          e_mm:        live?.current?.e       ?? 0,
          n_mm:        live?.current?.n       ?? 0,
          u_mm:        live?.current?.u       ?? 0,
          h_vel_mmday: live?.current?.h_vel   ?? 0,
          anomaly:     live?.current?.anomaly ?? 'NO',
        },
        liveRisk:  live?.current?.risk  ?? null,
        liveScore: live?.current?.score ?? null,
      })
    }).then(r=>r.json()).then(d => {
      setAiVerdict(d.text ?? d.content?.[0]?.text ?? '')
      setAiLoading(false)
    }).catch(() => {
      // Fallback verdict
      const lbl = risk === 'HIGH' ? 'CRITICAL' : risk === 'MEDIUM' ? 'WARNING' : 'NORMAL'
      setAiVerdict(`HEADLINE: ${selectedStation.name} slope indicators ${risk==='HIGH'?'show active movement requiring immediate action':risk==='MEDIUM'?'show elevated movement — close monitoring required':'are within normal seasonal parameters'}.\nRISK CLASS: ${lbl}\nCONFIDENCE: ${risk==='HIGH'?'88%':risk==='MEDIUM'?'74%':'91%'}\nREASONING:\n• GNSS horizontal velocity — ${risk==='HIGH'?'52%':risk==='MEDIUM'?'45%':'38%'}\n• Displacement trend — ${risk==='HIGH'?'28%':risk==='MEDIUM'?'30%':'35%'}\n• Historical baseline — ${risk==='HIGH'?'20%':'25%'}\nRECOMMENDED ACTION: ${risk==='HIGH'?'Close site access and dispatch inspection team within 2 hours.':risk==='MEDIUM'?'On-call engineer to review data within 4 hours.':'Continue routine monitoring. Review weekly summary.'}`)
      setAiLoading(false)
    })
  }, [selectedId, liveMap[selectedId ?? '']?.current?.risk])

  // Parse AI verdict fields
  function parseVerdict(text: string) {
    const get = (key: string) => {
      const m = text.match(new RegExp(`${key}:\\s*(.+)`))
      return m ? m[1].trim() : ''
    }
    const reasoningMatch = text.match(/REASONING:([\s\S]*?)RECOMMENDED ACTION:/i)
    const bullets = reasoningMatch ? reasoningMatch[1].trim().split('\n').filter(l=>l.trim().startsWith('•')).map(l=>l.trim()) : []
    return {
      headline  : get('HEADLINE'),
      riskClass : get('RISK CLASS'),
      confidence: get('CONFIDENCE'),
      reasoning : bullets,
      action    : get('RECOMMENDED ACTION'),
    }
  }

  const verdict = parseVerdict(aiVerdict)
  const confidenceNum = parseInt(verdict.confidence) || 0
  const isLowConfidence = confidenceNum > 0 && confidenceNum < 60

  // ─── Shared pieces: rendered by both the desktop overlay layout and the mobile stack ───
  const mapNode = (
          <MapContainer center={[4.43, 101.375]} zoom={11} style={{ width:'100%', height:'100%' }} zoomControl={false}>
            <TileLayer
              className="osm-dark-tiles"
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              maxZoom={19}
              attribution='&copy; OpenStreetMap contributors'/>
            {grid && overlayUrl && (
              <ImageOverlay url={overlayUrl} bounds={gridBounds(grid)} opacity={layer.opacity} zIndex={300}/>
            )}
            <MapController
              stations={stations}
              riskMap={riskMap}
              onNavigate={(id) => router.push(`/station/${id}`)}
              onSelect={setSelectedId}
              selectedId={selectedId}
            />
          </MapContainer>
  )
  const layerPanel = (
            <MapLayerPanel
              s={layer} onChange={patchLayer}
              grid={grid} gridError={gridError}
              stationName={selectedStation?.name ?? null}
              stationValue={stationLayerValue}
            />
  )
  const warningPanel = (
    <>
          <IntegratedWarning siteName={selectedStation?.name ?? '—'} deformRisk={deformRisk} deformationInOverall={false} {...wxState} rf={rfData}/>
          {selectedStation && (
            <div style={{ marginTop:10, ...GLASS, border:`1px solid ${C.border}`, padding:'10px 14px' }}>
              <div style={{ fontSize:9, color:C.textSecondary, letterSpacing:'0.12em', marginBottom:6 }}>CURRENT CONDITIONS</div>
              {wx?.current ? (
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'6px 10px', fontSize:11, fontFamily:"'IBM Plex Mono',monospace", color:C.textPrimary }}>
                  <div><span style={{ color:C.textSecondary }}>TEMP </span>{wx.current.temp?.toFixed(1) ?? '—'}°C</div>
                  <div><span style={{ color:C.textSecondary }}>HUM </span>{wx.current.rh?.toFixed(0) ?? '—'}%</div>
                  <div><span style={{ color:C.textSecondary }}>RAIN </span>{wx.current.rain?.toFixed(1) ?? '—'} mm/h</div>
                  <div><span style={{ color:C.textSecondary }}>WIND </span>{wx.current.wind?.toFixed(1) ?? '—'} m/s</div>
                  <div style={{ gridColumn:'1 / -1' }}><span style={{ color:C.textSecondary }}>VIS </span>{wx.current.vis?.toFixed(1) ?? '—'} km</div>
                </div>
              ) : (
                <div style={{ fontSize:10, color:C.textSecondary }}>{wxError ? 'Weather data unavailable' : 'Loading…'}</div>
              )}
              <div style={{ fontSize:9, color:C.textSecondary, marginTop:8 }}>
                Source: Open-Meteo{wx ? ` · updated ${new Date(wx.fetchedAt).toLocaleTimeString('en-GB')}` : ''}
              </div>
            </div>
          )}
    </>
  )
  const queueContent = (
    <>
          <div style={{ padding:'10px 12px 8px', borderBottom:`1px solid ${C.border}`, flexShrink:0 }}>
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ width:3, height:12, background:C.accent, display:'inline-block' }}/>
              <span style={{ fontSize:9, fontWeight:700, color:C.textSecondary, letterSpacing:'0.12em' }}>PRIORITY QUEUE</span>
              {counts.high > 0 && (
                <span style={{ marginLeft:'auto', fontSize:8, color:C.critical, fontFamily:"'IBM Plex Mono',monospace", fontWeight:700, letterSpacing:'0.1em', animation:'blink 1.5s step-end infinite' }}>
                  {counts.high} HIGH
                </span>
              )}
            </div>
          </div>
          <div style={{ flex:'0 1 auto', minHeight:0, maxHeight: QUEUE_CARD_H * QUEUE_VISIBLE, overflowY:'auto' }}>
            {sortedStations.map(s => (
              <AlertCard
                key={s.id}
                s={s}
                info={riskMap[s.id]}
                selected={selectedId === s.id}
                onClick={() => setSelectedId(s.id)}
              />
            ))}
          </div>
          <div style={{ padding:'8px 12px', borderTop:`1px solid ${C.border}`, flexShrink:0 }}>
            <button
              onClick={() => selectedStation && router.push(`/station/${selectedStation.id}`)}
              style={{ width:'100%', background:C.surfaceElevated, color:C.accent, border:`1px solid ${C.border}`, padding:'7px 0', fontSize:9, fontWeight:700, cursor:'pointer', letterSpacing:'0.1em', fontFamily:"'IBM Plex Mono',monospace" }}>
              OPEN SITE DETAIL →
            </button>
          </div>
    </>
  )
  const aiContent = selectedStation ? (
          <div style={{ display:'flex', gap:20, alignItems:'flex-start', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>

            {/* Site identity */}
            <div style={{ minWidth:160, borderRight:`1px solid ${C.border}`, paddingRight:20 }}>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.12em', marginBottom:4 }}>SELECTED SITE</div>
              <div style={{ fontSize:13, fontWeight:700, color:C.textPrimary, marginBottom:3 }}>{selectedStation.name}</div>
              <div style={{ fontSize:10, color:C.textSecondary, marginBottom:8 }}>{selectedStation.location}</div>
              <span style={{
                fontSize:9, fontWeight:700, letterSpacing:'0.12em',
                fontFamily:"'IBM Plex Mono',monospace",
                color: selectedCol, background: riskBg(selectedRisk),
                border: `1px solid ${selectedCol}44`,
                padding: '3px 8px',
              }}>{riskLabel(selectedRisk)}</span>
            </div>

            {/* AI Assessment — largest text on screen (§3.2) */}
            <div style={{ flex:1 }}>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.12em', marginBottom:6, display:'flex', alignItems:'center', gap:6 }}>
                <Brain size={9} color={C.accent}/> AI ASSESSMENT
                {aiLoading && <span style={{ color:C.accent, fontSize:8 }}>UPDATING…</span>}
                {!aiLoading && verdict.confidence && (
                  <div style={{ display:'flex', alignItems:'center', gap:4, marginLeft:'auto' }}>
                    <span style={{ fontSize:8, color:C.textSecondary }}>CONFIDENCE</span>
                    <div style={{ width:60, height:4, background:C.surface, borderRadius:2 }}>
                      <div style={{ width:`${confidenceNum}%`, height:'100%', background: confidenceNum>=80 ? C.normal : confidenceNum>=60 ? C.watch : C.warning, borderRadius:2 }}/>
                    </div>
                    <span style={{ fontSize:9, fontFamily:"'IBM Plex Mono',monospace", color:C.textPrimary, fontWeight:700 }}>{verdict.confidence}</span>
                  </div>
                )}
              </div>
              {aiLoading ? (
                <div style={{ fontSize:12, color:C.textSecondary }}>Generating assessment…</div>
              ) : (
                <>
                  <div style={{ fontSize:14, fontWeight:700, color:C.textPrimary, lineHeight:1.4, marginBottom:5 }}>
                    {verdict.headline || '—'}
                  </div>
                  {isLowConfidence && (
                    <div style={{ fontSize:10, color:C.watch, marginBottom:4 }}>AI is uncertain — operator judgement required</div>
                  )}
                </>
              )}
            </div>

            {/* Reasoning bullets (§5.2) */}
            {verdict.reasoning.length > 0 && (
              <div style={{ minWidth:180, borderLeft:`1px solid ${C.border}`, paddingLeft:20 }}>
                <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.12em', marginBottom:6 }}>REASONING SOURCES</div>
                {verdict.reasoning.map((b,i) => (
                  <div key={i} style={{ fontSize:10, color:C.textSecondary, marginBottom:4, lineHeight:1.4 }}>{b}</div>
                ))}
              </div>
            )}

            {/* Recommended Action (§5.2) */}
            <div style={{ minWidth:200, borderLeft:`1px solid ${C.border}`, paddingLeft:20 }}>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.12em', marginBottom:6 }}>RECOMMENDED ACTION</div>
              <div style={{ fontSize:11, color:selectedCol, fontWeight:600, lineHeight:1.5, marginBottom:10 }}>
                {verdict.action || '—'}
              </div>
              <div style={{ display:'flex', gap:6 }}>
                {selectedStation && acknowledgedMap[selectedStation.id] ? (
                  <div style={{ flex:1, fontSize:9, color:C.normal, fontFamily:"'IBM Plex Mono',monospace", padding:'5px 0', textAlign:'center' }}>
                    ✓ {acknowledgedMap[selectedStation.id]}
                  </div>
                ) : (
                  <button onClick={()=>{
                    if (!selectedStation) return
                    const now = new Date().toLocaleTimeString('en-GB')
                    setAcknowledgedMap(prev => ({ ...prev, [selectedStation.id]: `OPS-01 · ${now}` }))
                  }} style={{ flex:1, background:C.surfaceDeep, color:C.textSecondary, border:`1px solid ${C.border}`, padding:'5px 0', fontSize:9, fontWeight:700, cursor:'pointer', letterSpacing:'0.08em', fontFamily:"'IBM Plex Mono',monospace" }}>
                    ACKNOWLEDGE
                  </button>
                )}
                <button onClick={()=>selectedStation && router.push(`/station/${selectedStation.id}`)} style={{ flex:1, background:selectedCol, color:'white', border:'none', padding:'5px 0', fontSize:9, fontWeight:700, cursor:'pointer', letterSpacing:'0.08em', fontFamily:"'IBM Plex Mono',monospace" }}>
                  ESCALATE →
                </button>
              </div>
            </div>

          </div>
        ) : (
          <div style={{ fontSize:11, color:C.textSecondary, textAlign:'center', padding:'20px 0' }}>Select a site to view AI assessment</div>
  )
  const riskLegend = (
    <div style={{ ...GLASS, border:`1px solid ${C.border}`, padding:'7px 12px', display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>
      <span style={{ fontSize:8, fontWeight:700, color:C.textSecondary, letterSpacing:'0.12em' }}>RISK SCALE</span>
      {[['HIGH',C.critical],['MEDIUM',C.warning],['LOW',C.normal]].map(([l,c])=>(
        <div key={l} style={{ display:'flex', alignItems:'center', gap:5 }}>
          <span style={{ width:8, height:8, borderRadius:'50%', background:c, display:'inline-block', boxShadow:`0 0 4px ${c}88` }}/>
          <span style={{ fontSize:9, fontWeight:700, color:C.textSecondary, letterSpacing:'0.08em', fontFamily:"'IBM Plex Mono',monospace" }}>{l}</span>
        </div>
      ))}
    </div>
  )
  const dockBtn: CSSProperties = {
    ...GLASS, border:`1px solid ${C.border}`, color:C.accent, cursor:'pointer', textAlign:'left',
    padding:'7px 10px', fontSize:10, fontWeight:700, letterSpacing:'0.08em', fontFamily:"'IBM Plex Mono',monospace",
    display:'flex', alignItems:'center', gap:6, minWidth:0,
  }

  return (
    <div style={{ width:'100vw', height:'100vh', display:'flex', flexDirection:'column', background:C.surfaceDeep, fontFamily:"'IBM Plex Sans','Segoe UI',sans-serif", overflow:'hidden' }}>

      {/* ── ZONE 1: Status Ribbon (§3.1) ── */}
      <div style={{ background:C.surface, borderBottom:`1px solid ${C.border}`, padding: isMobile ? '8px 14px' : '0 20px', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap: isMobile ? 'wrap' : 'nowrap', gap: isMobile ? 8 : 0, minHeight:52, flexShrink:0 }}>

        {/* Brand */}
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <Satellite size={16} color={C.accent}/>
          <span style={{ fontSize:12, fontWeight:700, color:C.textPrimary, letterSpacing:'0.08em' }}>MyLandslide</span>
          {!isMobile && <>
            <span style={{ width:1, height:16, background:C.border }}/>
            <span style={{ fontSize:10, color:C.textSecondary, letterSpacing:'0.04em' }}>COMMAND CENTER</span>
          </>}
        </div>

        {/* Stats — hide on mobile to keep ribbon clean */}
        {!isMobile && (
          <div style={{ display:'flex', alignItems:'center', gap:1 }}>
            {[
              { label:'SITES ONLINE', value: counts.online,   color: C.normal,   icon: <Radio size={10}/> },
              { label:'HIGH',         value: counts.high,     color: counts.high>0     ? C.critical : C.textSecondary },
              { label:'MEDIUM',       value: counts.medium,   color: counts.medium>0   ? C.warning  : C.textSecondary },
              { label:'LOW',          value: counts.low,      color: counts.low>0      ? C.normal   : C.textSecondary },
            ].map((item, i) => (
              <div key={i} style={{ display:'flex', flexDirection:'column', alignItems:'center', padding:'0 16px', borderRight:`1px solid ${C.border}` }}>
                <div style={{ display:'flex', alignItems:'center', gap:4, color:item.color, fontSize:18, fontWeight:700, fontFamily:"'IBM Plex Mono',monospace" }}>
                  {item.icon}{item.value}
                </div>
                <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em', fontWeight:600 }}>{item.label}</div>
              </div>
            ))}
            <div style={{ display:'flex', flexDirection:'column', alignItems:'center', padding:'0 16px' }}>
              <div style={{ fontSize:14, fontWeight:700, fontFamily:"'IBM Plex Mono',monospace", color:C.accent }}>{serverTime.toLocaleTimeString('en-GB')}</div>
              <div style={{ fontSize:8, color:C.textSecondary, letterSpacing:'0.1em' }}>LOCAL TIME</div>
            </div>
          </div>
        )}

        {/* Mobile: compact counts + clock */}
        {isMobile && (
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            {counts.high > 0 && <span style={{ fontSize:11, fontWeight:700, color:C.critical, fontFamily:"'IBM Plex Mono',monospace" }}>{counts.high} HIGH</span>}
            {counts.medium > 0 && <span style={{ fontSize:11, fontWeight:700, color:C.warning,  fontFamily:"'IBM Plex Mono',monospace" }}>{counts.medium} MED</span>}
            <span style={{ fontSize:11, fontWeight:700, color:C.accent, fontFamily:"'IBM Plex Mono',monospace" }}>{serverTime.toLocaleTimeString('en-GB')}</span>
          </div>
        )}

        {/* Nav buttons */}
        <div style={{ display:'flex', gap:6 }}>
          {[
            { label: isMobile ? 'AI'      : 'AI ANALYSIS', icon:<Brain size={11}/>,    path:'/multisource' },
            { label: isMobile ? 'REPORTS' : 'REPORTS',     icon:<FileText size={11}/>, path:'/report'      },
            { label: isMobile ? 'ALERTS'  : 'ALERTS',      icon:<Bell size={11}/>,     path:'/alerts'      },
          ].map(b => (
            <button key={b.label} onClick={()=>router.push(b.path)} style={{
              display:'flex', alignItems:'center', gap: isMobile ? 0 : 5,
              background: C.surfaceElevated, color: C.accent,
              border: `1px solid ${C.border}`,
              padding: isMobile ? '5px 8px' : '5px 10px',
              fontSize:9, fontWeight:700, letterSpacing:'0.08em', cursor:'pointer',
              fontFamily:"'IBM Plex Mono',monospace",
            }}>
              {b.icon}{!isMobile && b.label}
            </button>
          ))}
        </div>
      </div>

      {isMobile ? (
        /* ── Mobile: stacked layout (to be reworked later) ── */
        <div style={{ flex:1, minHeight:0, overflowY:'auto', display:'flex', flexDirection:'column' }}>
          <div style={{ padding:10, background:C.surfaceDeep, flexShrink:0 }}>{warningPanel}</div>
          <div style={{ position:'relative', height:340, flexShrink:0 }}>
            <div style={{ position:'absolute', inset:0, isolation:'isolate' }}>{mapNode}</div>
            <div style={{ position:'absolute', top:12, left:12, zIndex:2 }}>{layerPanel}</div>
            <div style={{ position:'absolute', bottom:12, left:12, right:60, zIndex:2 }}><FiveDayRisk {...wxState} rf={rfData}/></div>
          </div>
          <div style={{ height:220, flexShrink:0, background:C.surface, borderTop:`1px solid ${C.border}`, display:'flex', flexDirection:'column', overflow:'hidden' }}>{queueContent}</div>
          <WeatherCharts {...wxState} columns="1fr"/>
          <div style={{ background:C.surfaceElevated, borderTop:`1px solid ${selectedStation ? selectedCol : C.border}`, padding:'10px 14px', flexShrink:0 }}>{aiContent}</div>
        </div>
      ) : (
        /* ── Desktop: the map fills everything below the ribbon; panels float on top ── */
        <div style={{ flex:1, minHeight:0, position:'relative', overflow:'hidden', display:'flex', flexDirection:'column' }}>
          <div style={{ position:'absolute', inset:0, isolation:'isolate', ['--dock-h' as any]: `${dockH}px` }}>{mapNode}</div>

          {/* Floating columns (occupy the space above the bottom dock) */}
          <div style={{ flex:1, minHeight:0, position:'relative', pointerEvents:'none', zIndex:2 }}>
            <div style={{ position:'absolute', top:12, left:12, width:300, maxHeight:'calc(100% - 12px)', overflowY:'auto', pointerEvents:'auto' }}>{warningPanel}</div>
            <div style={{ position:'absolute', top:12, left:322, maxHeight:'calc(100% - 12px)', overflowY:'auto', pointerEvents:'auto' }}>{layerPanel}</div>
            <div style={{ position:'absolute', top:12, right:12, width:280, maxHeight:'calc(100% - 12px)', display:'flex', flexDirection:'column', gap:10 }}>
              <div style={{ pointerEvents:'auto' }}>{riskLegend}</div>
              <div style={{ pointerEvents:'auto', ...GLASS, border:`1px solid ${C.border}`, display:'flex', flexDirection:'column', minHeight:0, overflow:'hidden' }}>{queueContent}</div>
            </div>
          </div>

          {/* Bottom dock: optional drawers + 5-day risk + toggles */}
          <div ref={dockRef} style={{ position:'relative', zIndex:2, padding:'0 12px 12px', pointerEvents:'none', display:'flex', flexDirection:'column', gap:8 }}>
            {chartsOpen && <div style={{ pointerEvents:'auto' }}><WeatherCharts {...wxState} columns="1fr 1fr 1.4fr" flush/></div>}
            {aiOpen && (
              <div style={{ pointerEvents:'auto', ...GLASS, border:`1px solid ${selectedStation ? selectedCol : C.border}66`, padding:'10px 20px' }}>{aiContent}</div>
            )}
            <div style={{ display:'flex', gap:8, alignItems:'stretch' }}>
              <div style={{ flex:1, minWidth:0, pointerEvents:'auto' }}><FiveDayRisk {...wxState} rf={rfData}/></div>
              <div style={{ width:240, display:'flex', flexDirection:'column', gap:8, pointerEvents:'auto' }}>
                <button onClick={()=>setChartsOpen(o=>!o)} style={{ ...dockBtn, flex:1 }} aria-expanded={chartsOpen}>
                  <CloudRain size={12}/> WEATHER CHARTS
                  <span style={{ marginLeft:'auto' }}>{chartsOpen ? <ChevronDown size={13}/> : <ChevronUp size={13}/>}</span>
                </button>
                <button onClick={()=>setAiOpen(o=>!o)} style={{ ...dockBtn, flex:1 }} aria-expanded={aiOpen}>
                  <Brain size={12} style={{ flexShrink:0 }}/>
                  <span style={{ display:'flex', flexDirection:'column', minWidth:0 }}>
                    <span>AI ASSESSMENT</span>
                    {!aiOpen && verdict.headline && (
                      <span style={{ fontSize:9, fontWeight:400, letterSpacing:0, color:C.textSecondary, fontFamily:"'IBM Plex Sans',sans-serif", whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{verdict.headline}</span>
                    )}
                  </span>
                  <span style={{ marginLeft:'auto', flexShrink:0 }}>{aiOpen ? <ChevronDown size={13}/> : <ChevronUp size={13}/>}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes ripple { 0%{transform:scale(1);opacity:0.6} 100%{transform:scale(3);opacity:0} }
        @keyframes blink  { 0%,100%{opacity:1} 50%{opacity:0.3} }
        .mylandslide-popup .leaflet-popup-content-wrapper {
          background: ${C.surface} !important;
          border: 1px solid ${C.border} !important;
          border-radius: 0 !important;
          padding: 0 !important;
          box-shadow: 0 8px 24px rgba(0,0,0,0.4) !important;
        }
        .mylandslide-popup .leaflet-popup-tip { background: ${C.surface} !important; }
        .mylandslide-popup .leaflet-popup-content { margin: 0 !important; }
        .leaflet-bottom.leaflet-right { margin-bottom: var(--dock-h, 0px); }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: ${C.surfaceDeep}; }
        ::-webkit-scrollbar-thumb { background: ${C.surfaceElevated}; border-radius: 2px; }
      `}</style>
    </div>
  )
}