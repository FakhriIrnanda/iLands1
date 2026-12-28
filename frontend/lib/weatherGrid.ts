import { fetchOpenMeteo, SOURCE } from './openMeteo'
import { diskGet, diskSet } from './diskCache'
import { GRID_HOURS, GRID_NOW_IDX, type VarKey, type WeatherGrid } from './weatherTypes'

// Server-side only. One Open-Meteo request for a 6×9 grid (~15 km spacing) around Cameron
// Highlands, wide enough to cover a full-width map; cached in memory for 1 h so every
// browser shares a single upstream call. The model (ECMWF IFS) is ~9 km, so a much
// finer grid would not add detail.
// 13 x 13 points, 0.15° (~16 km) apart, centred on Cameron Highlands (4.5°N, 101.4°E). Wide enough that the map can fade
// this grid smoothly into the coarse regional one, in a circle, rather than ending in a visible box.
const GRID_LATS = Array.from({ length: 13 }, (_, i) => Math.round((3.6 + 0.15 * i) * 100) / 100)
const GRID_LONS = Array.from({ length: 13 }, (_, i) => Math.round((100.5 + 0.15 * i) * 100) / 100)
const TTL_MS = 3 * 60 * 60 * 1000   // 3 h: 169 points per refresh is expensive, and the model only updates every few hours

let cache: { at: number; data: WeatherGrid } | null = null
let inflight: Promise<WeatherGrid> | null = null

async function fetchGrid(): Promise<WeatherGrid> {
  const pts: { lat: number; lon: number }[] = []
  for (const lat of GRID_LATS) for (const lon of GRID_LONS) pts.push({ lat, lon })

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p.lat).join(',')}` +
    `&longitude=${pts.map(p => p.lon).join(',')}` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover,visibility` +
    `&wind_speed_unit=ms&timezone=Asia%2FKuala_Lumpur&past_days=1&forecast_days=7${SOURCE}`

  const j = await fetchOpenMeteo(url, 60000)
  const locs: any[] = Array.isArray(j) ? j : [j]
  if (locs.length !== pts.length) throw new Error(`Expected ${pts.length} locations, got ${locs.length}`)

  const times: string[] = locs[0]?.hourly?.time
  if (!times?.length) throw new Error('Open-Meteo returned no hourly data')

  const offsetMs = (typeof locs[0].utc_offset_seconds === 'number' ? locs[0].utc_offset_seconds : 8 * 3600) * 1000
  const nowTime = new Date(Date.now() + offsetMs).toISOString().slice(0, 13) + ':00'
  let nowIdx = 0
  for (let i = 0; i < times.length; i++) if (times[i] <= nowTime) nowIdx = i
  const start = nowIdx - GRID_NOW_IDX
  if (start < 0 || start + GRID_HOURS > times.length) throw new Error('Not enough hourly range for grid window')

  const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null)
  const pick = (loc: any, field: string, scale = 1): (number | null)[] => {
    const arr: unknown[] = loc?.hourly?.[field] ?? []
    return Array.from({ length: GRID_HOURS }, (_, k) => {
      const v = num(arr[start + k])
      return v == null ? null : Math.round(v * scale * 10) / 10
    })
  }

  const series: Record<VarKey | 'dir' | 'cloud', (number | null)[][]> = {
    rain: locs.map(l => pick(l, 'precipitation')),
    temp: locs.map(l => pick(l, 'temperature_2m')),
    wind: locs.map(l => pick(l, 'wind_speed_10m')),
    dir:  locs.map(l => pick(l, 'wind_direction_10m')),
    cloud: locs.map(l => pick(l, 'cloud_cover')),
    rh:   locs.map(l => pick(l, 'relative_humidity_2m')),
    vis:  locs.map(l => pick(l, 'visibility', 0.001)), // m → km
  }
  return { fetchedAt: new Date().toISOString(), nowTime, lats: GRID_LATS, lons: GRID_LONS, series }
}

export async function getWeatherGrid(): Promise<WeatherGrid> {
  if (!cache) cache = diskGet<WeatherGrid>('grid-ecmwf')      // survives a server reload
  if (cache && Date.now() - cache.at < TTL_MS) return cache.data
  if (!inflight) {
    inflight = fetchGrid()
      .then(data => { cache = { at: Date.now(), data }; diskSet('grid-ecmwf', cache.at, data); return data })
      .catch(err => {
        // Serve the last good grid (its fetchedAt shows its age) rather than failing outright
        if (cache) return cache.data
        throw err
      })
      .finally(() => { inflight = null })
  }
  return inflight
}
