import { GRID_HOURS, GRID_NOW_IDX, type WeatherGrid } from './weatherTypes'

// Colour layers for the map: same ramps as the standalone world map, smoothed with bicubic
// (Catmull-Rom) interpolation. Source data is the Open-Meteo grid already used by the dashboard.

export type WxKey = 'rain' | 'temp' | 'cloud'
type Stop = [number, [number, number, number, number]]

export interface Ramp {
  label: string; unit: string; opacity: number
  min: number; max: number; gamma?: number
  stops: Stop[]
  ticks: number[]            // legend ticks, evenly spaced on the bar (piecewise-linear scale)
  decimals: number
  lastTickPlus?: boolean
  note?: string
}

export const RAMPS: Record<WxKey, Ramp> = {
  temp: {
    // same colours as the world map, stretched over a local range: Cameron stays within ~12-30 °C, so the world scale (-40..45) would look flat
    label: 'Air temperature', unit: '°C', opacity: 0.72, min: 5, max: 35, decimals: 1,
    stops: [[5, [70, 130, 235, 1]], [10, [110, 220, 235, 1]], [15, [120, 215, 130, 1]], [20, [245, 235, 90, 1]],
            [26, [250, 160, 60, 1]], [32, [235, 70, 55, 1]], [35, [150, 25, 60, 1]]],
    ticks: [10, 15, 20, 25, 30],
  },
  rain: {
    label: 'Rain per 3 h', unit: 'mm', opacity: 0.8, min: 0, max: 40, gamma: 0.5, decimals: 1,
    stops: [[0, [90, 170, 255, 0]], [0.25, [90, 170, 255, 0]], [0.6, [90, 170, 255, 0.5]], [1.2, [50, 120, 255, 0.8]], [3, [70, 215, 130, 0.88]],
            [8, [250, 225, 70, 0.92]], [16, [255, 130, 50, 0.95]], [30, [235, 50, 70, 0.97]], [40, [240, 90, 220, 1]]],
    ticks: [0, 1, 3, 8, 16, 40],
    lastTickPlus: true,
  },
  cloud: {
    label: 'Cloud cover', unit: '%', opacity: 1, min: 0, max: 100, decimals: 0,
    stops: [[0, [255, 255, 255, 0]], [30, [255, 255, 255, 0.12]], [60, [255, 255, 255, 0.45]], [100, [255, 255, 255, 0.9]]],
    ticks: [0, 25, 50, 75, 100],
  },
}

// ─── colour lookup tables (512 entries per ramp) ─────────────────────────────
const LUT_N = 512
const luts: Partial<Record<WxKey, Uint8ClampedArray>> = {}
function colourAt(r: Ramp, v: number): [number, number, number, number] {
  let k = 0
  while (k < r.stops.length - 2 && v > r.stops[k + 1][0]) k++
  const [v0, c0] = r.stops[k], [v1, c1] = r.stops[k + 1]
  const t = Math.max(0, Math.min(1, (v - v0) / (v1 - v0)))
  return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t, c0[3] + (c1[3] - c0[3]) * t]
}
function lutFor(key: WxKey): Uint8ClampedArray {
  let lut = luts[key]
  if (lut) return lut
  const r = RAMPS[key]
  lut = new Uint8ClampedArray(LUT_N * 4)
  for (let i = 0; i < LUT_N; i++) {
    const v = r.min + (r.max - r.min) * Math.pow(i / (LUT_N - 1), 1 / (r.gamma || 1))
    const [R, G, B, A] = colourAt(r, v)
    lut[i * 4] = R; lut[i * 4 + 1] = G; lut[i * 4 + 2] = B; lut[i * 4 + 3] = 255 * A
  }
  return (luts[key] = lut)
}

/** CSS gradient for the legend: even steps between the tick values, opaque colours. */
export function legendGradient(key: WxKey): string {
  const r = RAMPS[key], t = r.ticks, parts: string[] = []
  const N = 28
  for (let i = 0; i <= N; i++) {
    const x = i / N * (t.length - 1), a = Math.min(t.length - 2, Math.floor(x)), f = x - a
    const v = t[a] + (t[a + 1] - t[a]) * f
    const [R, G, B] = colourAt(r, v)
    parts.push(`rgb(${R | 0},${G | 0},${B | 0}) ${(i / N * 100).toFixed(1)}%`)
  }
  return `linear-gradient(to right, ${parts.join(', ')})`
}

// ─── fields on the grid ──────────────────────────────────────────────────────
export type FieldKey = 'rain3' | 'rain24' | 'temp' | 'cloud' | 'rh' | 'wind' | 'u' | 'v'

export const clampHour = (h: number) => Math.max(0, Math.min(GRID_HOURS - 1, h))

function filled(arr: number[]): Float32Array {
  const out = new Float32Array(arr.length)
  let sum = 0, n = 0
  for (const v of arr) if (Number.isFinite(v)) { sum += v; n++ }
  const mean = n ? sum / n : 0
  for (let i = 0; i < arr.length; i++) out[i] = Number.isFinite(arr[i]) ? arr[i] : mean
  return out
}

const sumWindow = (hours: (number | null)[], end: number, len: number): number => {
  let s = 0, n = 0
  for (let h = Math.max(0, end - len + 1); h <= end; h++) { const v = hours[h]; if (v != null) { s += v; n++ } }
  return n >= Math.ceil(len / 2) ? s : NaN
}

/** One value per grid point. `hour` may be fractional: the field is blended between the two neighbouring hours (smooth playback). */
export function fieldValues(grid: WeatherGrid, key: FieldKey, hour: number): Float32Array {
  const h = clampHour(hour), a = Math.floor(h), f = h - a
  const A = hourField(grid, key, a)
  if (f < 0.02) return A
  const B = hourField(grid, key, Math.min(GRID_HOURS - 1, a + 1)), out = new Float32Array(A.length)
  for (let i = 0; i < A.length; i++) out[i] = A[i] + (B[i] - A[i]) * f
  return out
}

/** One value per grid point for a whole hour (index 0..167; GRID_NOW_IDX is "now"). Rain is the total ending at that hour. */
function hourField(grid: WeatherGrid, key: FieldKey, h: number): Float32Array {
  const S = grid.series
  const at = (name: keyof typeof S) => S[name].map(a => a[h] ?? NaN)
  switch (key) {
    case 'rain3': return filled(S.rain.map(a => sumWindow(a, h, 3)))
    case 'rain24': return filled(S.rain.map(a => sumWindow(a, h, 24)))
    case 'temp': return filled(at('temp'))
    case 'cloud': return filled(at('cloud'))
    case 'rh': return filled(at('rh'))
    case 'wind': return filled(at('wind'))
    case 'u': case 'v': {
      const spd = at('wind'), dir = at('dir')
      return filled(spd.map((s, i) => {
        if (!Number.isFinite(s) || !Number.isFinite(dir[i])) return NaN
        const a = dir[i] * Math.PI / 180                      // direction the wind comes FROM
        return key === 'u' ? -s * Math.sin(a) : -s * Math.cos(a)
      }))
    }
  }
}

// ─── bicubic sampling (Catmull-Rom) ──────────────────────────────────────────
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))

export function sampleCubic(grid: WeatherGrid, F: Float32Array, lat: number, lon: number): number {
  const ny = grid.lats.length, nx = grid.lons.length
  const dy = (grid.lats[ny - 1] - grid.lats[0]) / (ny - 1), dx = (grid.lons[nx - 1] - grid.lons[0]) / (nx - 1)
  const fy = Math.max(0, Math.min(ny - 1, (lat - grid.lats[0]) / dy))
  const fx = Math.max(0, Math.min(nx - 1, (lon - grid.lons[0]) / dx))
  const y1 = Math.min(ny - 2, Math.floor(fy)), x1 = Math.min(nx - 2, Math.floor(fx))
  const ty = fy - y1, tx = fx - x1
  const cy = (y: number) => Math.max(0, Math.min(ny - 1, y)), cx = (x: number) => Math.max(0, Math.min(nx - 1, x))
  const row = (y: number) => cr(F[cy(y) * nx + cx(x1 - 1)], F[cy(y) * nx + cx(x1)], F[cy(y) * nx + cx(x1 + 1)], F[cy(y) * nx + cx(x1 + 2)], tx)
  return cr(row(y1 - 1), row(y1), row(y1 + 1), row(y1 + 2), ty)
}

export function gridBounds(grid: WeatherGrid): [[number, number], [number, number]] {
  return [[grid.lats[0], grid.lons[0]], [grid.lats[grid.lats.length - 1], grid.lons[grid.lons.length - 1]]]
}

export function inside(grid: WeatherGrid, lat: number, lon: number): boolean {
  const [[a, b], [c, d]] = gridBounds(grid)
  return lat >= a && lat <= c && lon >= b && lon <= d
}

// ─── two grids: wide coarse one + fine Cameron one on top ─────────────────────
export interface GridSet { fine: WeatherGrid | null; region: WeatherGrid | null }
type Bounds = [[number, number], [number, number]]
type GridBounds = Bounds
// The fine grid fades into the coarse one in a circle, so no box edge shows. All five stations sit in the fully-fine core.

/** The grid whose clock the time slider uses. */
export const refGrid = (set: GridSet): WeatherGrid | null => set.fine ?? set.region
/** Area covered by any data. */
export const coverage = (set: GridSet): Bounds | null => { const g = set.region ?? set.fine; return g ? gridBounds(g) : null }
export const insideSet = (set: GridSet, lat: number, lon: number) => { const g = set.region ?? set.fine; return !!g && inside(g, lat, lon) }

/** The two grids are fetched at different times, so their "now" can differ by an hour or more. */
function hourIn(grid: WeatherGrid, ref: WeatherGrid, hour: number): number {
  const diff = (Date.parse(`${ref.nowTime}:00Z`) - Date.parse(`${grid.nowTime}:00Z`)) / 3600000
  return hour + (Number.isFinite(diff) ? diff : 0)
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** 1 well inside the fine grid, 0 outside, with a soft edge. */
function blend(bd: Bounds, lat: number, lon: number): number {
  const [[a, b], [c, d]] = bd
  // round fade from the centre: full strength in the core, zero before the edge, so the fine area has no corners
  const R = Math.min(c - a, d - b) / 2
  const r = Math.hypot(lat - (a + c) / 2, (lon - (b + d) / 2) * Math.cos(((a + c) / 2) * Math.PI / 180))
  const t = clamp01(1 - (r - 0.45 * R) / (0.5 * R))
  return t * t * (3 - 2 * t)                           // smoothstep: no visible crease at either end
}
function fineWeight(fine: WeatherGrid, lat: number, lon: number): number { return blend(gridBounds(fine), lat, lon) }

/** Value at a point for the hour, blending the fine grid into the coarse one. Build once per hour, call per point. */
export function makeSampler(set: GridSet, key: FieldKey, hour: number): (lat: number, lon: number) => number {
  const ref = refGrid(set)
  if (!ref) return () => NaN
  const fine = set.fine, region = set.region
  const F = fine ? fieldValues(fine, key, hourIn(fine, ref, hour)) : null
  const R = region ? fieldValues(region, key, hourIn(region, ref, hour)) : null
  return (lat, lon) => {
    const w = fine && F ? fineWeight(fine, lat, lon) : 0
    const a = w > 0 && fine && F ? sampleCubic(fine, F, lat, lon) : 0
    if (w >= 1) return a
    const b = region && R ? sampleCubic(region, R, lat, lon) : (fine && F ? sampleCubic(fine, F, lat, lon) : NaN)
    return w <= 0 ? b : a * w + b * (1 - w)
  }
}

// ─── overlay image ───────────────────────────────────────────────────────────
const imageCache = new Map<string, string>()
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))
const mercLat = (y: number) => Math.atan(Math.sinh(y)) * 180 / Math.PI

/**
 * PNG data URL of the smoothed layer for one grid and hour (browser only), cached.
 * Rows are spaced evenly in map (Mercator) space, so the image lines up with the map at any latitude.
 * `edge`: degrees over which the image fades out at its own border. `cutout`: the fine grid's area, which a
 * coarse image fades out of so the two do not stack.
 */
export function renderLayer(grid: WeatherGrid, key: WxKey, hour: number, width: number, opts: { edge: number; cutout?: GridBounds | null; isFine?: boolean }, ref: WeatherGrid = grid): string | null {
  if (typeof document === 'undefined') return null
  hour = Math.round(hour * 20) / 20
  const cut = opts.cutout ? `${opts.cutout[0]}${opts.cutout[1]}` : ''
  const id = `${grid.fetchedAt}|${key}|${hour}|${width}|${opts.edge}|${opts.isFine ? 'f' : 'r'}|${cut}|${ref.nowTime}|v2`
  const hit = imageCache.get(id)
  if (hit) return hit

  const F = fieldValues(grid, key === 'rain' ? 'rain3' : key, hourIn(grid, ref, hour))
  const [[latMin, lonMin], [latMax, lonMax]] = gridBounds(grid)
  const y0 = mercY(latMax), y1 = mercY(latMin), lonSpanRad = (lonMax - lonMin) * Math.PI / 180
  const height = Math.max(64, Math.round(width * (y0 - y1) / lonSpanRad))
  const canvas = document.createElement('canvas')
  canvas.width = width; canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(width, height)
  const r = RAMPS[key], lut = lutFor(key), g = r.gamma || 1
  const cb = opts.cutout, own: Bounds = [[latMin, lonMin], [latMax, lonMax]]

  for (let y = 0; y < height; y++) {
    const lat = mercLat(y0 + (y1 - y0) * (y + 0.5) / height)
    for (let x = 0; x < width; x++) {
      const lon = lonMin + (lonMax - lonMin) * (x + 0.5) / width
      let v = sampleCubic(grid, F, lat, lon)
      if (key === 'rain' && v < 0) v = 0                // cubic overshoot can dip below zero
      const q = Math.max(0, Math.min(1, (v - r.min) / (r.max - r.min)))
      const li = Math.round(Math.pow(q, g) * (LUT_N - 1)) * 4
      let a = opts.isFine ? blend(own, lat, lon) : clamp01(Math.min(lat - latMin, latMax - lat, lon - lonMin, lonMax - lon) / opts.edge)
      if (cb) a *= 1 - blend(cb, lat, lon)
      const o = (y * width + x) * 4
      img.data[o] = lut[li]; img.data[o + 1] = lut[li + 1]; img.data[o + 2] = lut[li + 2]; img.data[o + 3] = lut[li + 3] * a
    }
  }
  ctx.putImageData(img, 0, 0)
  const url = canvas.toDataURL('image/png')
  if (imageCache.size > 60) imageCache.delete(imageCache.keys().next().value as string)
  imageCache.set(id, url)
  return url
}

// ─── time helpers ────────────────────────────────────────────────────────────
/** Local (Malaysia) time of grid hour index, as a Date whose UTC fields hold that local time. */
export function hourDate(nowTime: string, hour: number): Date {
  const d = new Date(`${nowTime}:00Z`)
  d.setUTCHours(d.getUTCHours() + (hour - GRID_NOW_IDX))
  return d
}
export function hourLabel(nowTime: string, hour: number, clock = Date.now()): { main: string; sub: string } {
  const d = hourDate(nowTime, Math.round(hour))
  const main = d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })
  // measured from the clock, not from when the grid was fetched: a cached grid can be hours old
  const dh = (d.getTime() - Math.floor((clock + 8 * 3600e3) / 3600e3) * 3600e3) / 3600e3
  return { main: `${main} MYT`, sub: dh === 0 ? 'Now' : dh > 0 ? `+${dh} h forecast` : `${-dh} h ago` }
}

export const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
export const compass = (deg: number) => COMPASS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]
