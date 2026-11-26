import { fetchOpenMeteo } from './openMeteo'
import { GRID_HOURS, GRID_NOW_IDX, type VarKey, type WeatherGrid } from './weatherTypes'

// Server-side only. One Open-Meteo request for a 6×9 grid (~15 km spacing) around Cameron
// Highlands, wide enough to cover a full-width map; cached in memory for 30 min so every
// browser shares a single upstream call. The model behind Open-Meteo is ~10–25 km, so a
// finer grid would not add detail.
const GRID_LATS = [4.10, 4.24, 4.38, 4.52, 4.66, 4.80]
const GRID_LONS = [100.760, 100.912, 101.064, 101.216, 101.368, 101.520, 101.672, 101.824, 101.976]
const TTL_MS = 30 * 60 * 1000

let cache: { at: number; data: WeatherGrid } | null = null
let inflight: Promise<WeatherGrid> | null = null

async function fetchGrid(): Promise<WeatherGrid> {
  const pts: { lat: number; lon: number }[] = []
  for (const lat of GRID_LATS) for (const lon of GRID_LONS) pts.push({ lat, lon })

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p.lat).join(',')}` +
    `&longitude=${pts.map(p => p.lon).join(',')}` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,visibility` +
    `&wind_speed_unit=ms&timezone=Asia%2FKuala_Lumpur&past_days=1&forecast_days=7`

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

  const series: Record<VarKey, (number | null)[][]> = {
    rain: locs.map(l => pick(l, 'precipitation')),
    temp: locs.map(l => pick(l, 'temperature_2m')),
    wind: locs.map(l => pick(l, 'wind_speed_10m')),
    rh:   locs.map(l => pick(l, 'relative_humidity_2m')),
    vis:  locs.map(l => pick(l, 'visibility', 0.001)), // m → km
  }
  return { fetchedAt: new Date().toISOString(), nowTime, lats: GRID_LATS, lons: GRID_LONS, series }
}

export async function getWeatherGrid(): Promise<WeatherGrid> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.data
  if (!inflight) {
    inflight = fetchGrid()
      .then(data => { cache = { at: Date.now(), data }; return data })
      .catch(err => {
        // Serve the last good grid (its fetchedAt shows its age) rather than failing outright
        if (cache) return cache.data
        throw err
      })
      .finally(() => { inflight = null })
  }
  return inflight
}
