import { GRID_NOW_IDX, type VarKey, type WeatherGrid, type WeatherPayload } from './weatherTypes'

export type LayerMode = 'recent' | 'forecast'

export interface LayerVar {
  label: string
  unit: string
  ticks: number[]          // legend ticks, evenly spaced on the colour bar (piecewise-linear scale)
  kind: 'sum24' | 'instant'
  decimals: number
  lastTickPlus?: boolean   // show "100+" on the last tick
}

export const LAYER_VARS: Record<VarKey, LayerVar> = {
  rain: { label: 'Rainfall',    unit: 'mm',  ticks: [0, 10, 25, 50, 100],  kind: 'sum24',   decimals: 1, lastTickPlus: true },
  temp: { label: 'Temperature', unit: '°C',  ticks: [10, 15, 20, 25, 30],  kind: 'instant', decimals: 1, lastTickPlus: true },
  wind: { label: 'Wind speed',  unit: 'm/s', ticks: [0, 2, 4, 6, 10],      kind: 'instant', decimals: 1, lastTickPlus: true },
  rh:   { label: 'Humidity',    unit: '%',   ticks: [0, 25, 50, 75, 100],  kind: 'instant', decimals: 0 },
  vis:  { label: 'Visibility',  unit: 'km',  ticks: [0, 5, 10, 20, 30],    kind: 'instant', decimals: 1, lastTickPlus: true },
}
export const LAYER_ORDER: VarKey[] = ['rain', 'temp', 'wind', 'rh', 'vis']
export const LEAD_HOURS = [24, 48, 72, 96, 120, 144]

// ─── colour ramps ───────────────────────────────────────────────────────────
// Red, orange and green are reserved for risk levels, so no map layer uses them.
type Stops = [number, number, number][]
const BLUE: Stops = [[198, 232, 255], [133, 202, 250], [79, 168, 232], [42, 122, 214], [31, 84, 178], [28, 52, 130]]
const COOL_TO_VIOLET: Stops = [[170, 226, 255], [91, 182, 245], [86, 128, 224], [110, 92, 206], [138, 66, 180]]
const stopsFor = (key: VarKey): Stops => (key === 'temp' ? COOL_TO_VIOLET : BLUE)
function ramp(t: number, stops: Stops): [number, number, number] {
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x)), f = x - i
  const a = stops[i], b = stops[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}
function norm(key: VarKey, v: number): number {
  const t = LAYER_VARS[key].ticks, n = t.length
  if (v <= t[0]) return 0
  if (v >= t[n - 1]) return 1
  let i = 0
  while (v > t[i + 1]) i++
  return (i + (v - t[i]) / (t[i + 1] - t[i])) / (n - 1)
}
export function legendGradientCss(key: VarKey): string {
  const stops = stopsFor(key)
  const parts = stops.map((c, i) => `rgb(${c.join(',')}) ${(i / (stops.length - 1)) * 100}%`)
  return `linear-gradient(to right, ${parts.join(', ')})`
}

export function formatValue(key: VarKey, v: number | null): string {
  if (v == null) return '—'
  const d = LAYER_VARS[key].decimals
  return `${v.toFixed(d)} ${LAYER_VARS[key].unit}`
}

// ─── values on the grid ─────────────────────────────────────────────────────
// lead = 0 → "recent" (now / past 24 h). lead = 24..144 → forecast valid at now + lead.
// Rainfall is the 24 h total ending at the valid time; other variables are the hourly value.
export function gridValues(grid: WeatherGrid, key: VarKey, lead: number): (number | null)[] {
  const kind = LAYER_VARS[key].kind
  return grid.series[key].map(hours => {
    if (kind === 'instant') return hours[GRID_NOW_IDX + lead] ?? null
    const win = hours.slice(lead, lead + 24)
    const vals = win.filter((v): v is number => v != null)
    if (vals.length < 12) return null // not enough data: show nothing rather than a false 0
    return Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10
  })
}

// Exact value at the station's own coordinate (from the per-station feed), same definition
// as gridValues(): 24 h total for rain, hourly value otherwise. Used for the panel readout so
// it agrees with the 5-day bar; the map colour is interpolated and can differ near a station.
export function stationPointValue(wx: WeatherPayload | null, key: VarKey, lead: number): number | null {
  if (!wx) return null
  if (key === 'rain') {
    if (lead === 0) {
      const vals = wx.past.map(h => h.rain).filter((v): v is number => v != null)
      return vals.length >= 12 ? Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10 : null
    }
    return wx.days[lead / 24 - 1]?.rain24 ?? null
  }
  const field = { temp: 'temp', wind: 'wind', rh: 'rh', vis: 'vis' }[key] as 'temp' | 'wind' | 'rh' | 'vis'
  const h = lead === 0 ? wx.current : wx.forecast[lead - 1]
  return h ? h[field] : null
}

function cellIndex(axis: number[], x: number): [number, number] {
  const n = axis.length
  if (x <= axis[0]) return [0, 0]
  if (x >= axis[n - 1]) return [n - 2, 1]
  let i = 0
  while (x > axis[i + 1]) i++
  return [i, (x - axis[i]) / (axis[i + 1] - axis[i])]
}

// Bilinear interpolation; a missing corner is ignored instead of poisoning the cell.
export function sampleAt(grid: WeatherGrid, values: (number | null)[], lat: number, lon: number): number | null {
  const [i, fy] = cellIndex(grid.lats, lat)
  const [j, fx] = cellIndex(grid.lons, lon)
  const w = grid.lons.length
  const c = [
    [values[i * w + j],       (1 - fy) * (1 - fx)],
    [values[i * w + j + 1],   (1 - fy) * fx],
    [values[(i + 1) * w + j], fy * (1 - fx)],
    [values[(i + 1) * w + j + 1], fy * fx],
  ] as [number | null | undefined, number][]
  let sum = 0, wt = 0
  for (const [v, k] of c) if (v != null) { sum += v * k; wt += k }
  return wt > 0 ? sum / wt : null
}

export function gridBounds(grid: WeatherGrid): [[number, number], [number, number]] {
  return [[grid.lats[0], grid.lons[0]], [grid.lats[grid.lats.length - 1], grid.lons[grid.lons.length - 1]]]
}

// Paint the interpolated field into a canvas and return it as a PNG data URL (browser only).
export function renderOverlay(grid: WeatherGrid, key: VarKey, lead: number, width = 512): string | null {
  if (typeof document === 'undefined') return null
  const values = gridValues(grid, key, lead)
  const [[latMin, lonMin], [latMax, lonMax]] = gridBounds(grid)
  // keep roughly square pixels (1° lon ≈ 1° lat near the equator)
  const height = Math.max(64, Math.round(width * (latMax - latMin) / (lonMax - lonMin)))
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(width, height)
  const FADE = 0.04 // soften the rectangle's edge so it doesn't look like a hard box

  for (let y = 0; y < height; y++) {
    const ty = (y + 0.5) / height
    const lat = latMax - ty * (latMax - latMin)
    for (let x = 0; x < width; x++) {
      const tx = (x + 0.5) / width
      const lon = lonMin + tx * (lonMax - lonMin)
      const v = sampleAt(grid, values, lat, lon)
      const o = (y * width + x) * 4
      if (v == null) { img.data[o + 3] = 0; continue }
      const level = norm(key, v)
      const [r, g, b] = ramp(level, stopsFor(key))
      const edge = Math.min(tx, 1 - tx, ty, 1 - ty)
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b
      // rain: dry ground stays see-through so the base map is visible; it gets denser with more rain
      const density = key === 'rain' ? Math.min(1, level * 1.6) : 1
      img.data[o + 3] = 255 * density * Math.min(1, edge / FADE)
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL('image/png')
}

// "MM-DD HH:00" for the moment the layer is valid
export function validTimeLabel(nowTime: string, lead: number): string {
  const d = new Date(`${nowTime}:00Z`)
  d.setUTCHours(d.getUTCHours() + lead)
  return d.toISOString().slice(5, 16).replace('T', ' ')
}
