import { fetchOpenMeteo, SOURCE } from './openMeteo'
import { diskGet, diskSet } from './diskCache'
import { GRID_HOURS, GRID_NOW_IDX, type WeatherGrid } from './weatherTypes'

// Server-side only. Coarse grid (2°, ~220 km) over Malaysia and Indonesia, for the wide view. The fine Cameron
// grid (lib/weatherGrid.ts) is drawn on top of it. One Open-Meteo request, cached for 6 h: the models only
// update every 6 h, and a request this size costs a lot of the free allowance, so refreshing it more often
// would be wasteful. Visibility is not requested (the map does not show it).
export const REGION_LATS = Array.from({ length: 11 }, (_, i) => -12 + 2 * i)     // -12 .. 8
export const REGION_LONS = Array.from({ length: 25 }, (_, i) => 94 + 2 * i)      // 94 .. 142
const TTL_MS = 6 * 60 * 60 * 1000   // 6 h: the models update every 6 h, and 275 points per refresh is expensive

let cache: { at: number; data: WeatherGrid } | null = null
let inflight: Promise<WeatherGrid> | null = null

async function fetchRegion(): Promise<WeatherGrid> {
  const pts: { lat: number; lon: number }[] = []
  for (const lat of REGION_LATS) for (const lon of REGION_LONS) pts.push({ lat, lon })
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${pts.map(p => p.lat).join(',')}` +
    `&longitude=${pts.map(p => p.lon).join(',')}` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m,cloud_cover` +
    `&wind_speed_unit=ms&timezone=Asia%2FKuala_Lumpur&past_days=1&forecast_days=7${SOURCE}`

  const j = await fetchOpenMeteo(url, 90000)
  const locs: any[] = Array.isArray(j) ? j : [j]
  if (locs.length !== pts.length) throw new Error(`Expected ${pts.length} locations, got ${locs.length}`)
  const times: string[] = locs[0]?.hourly?.time
  if (!times?.length) throw new Error('Open-Meteo returned no hourly data')

  // same hour indexing as the fine grid (index 23 = now), so both grids line up in time
  const offsetMs = (typeof locs[0].utc_offset_seconds === 'number' ? locs[0].utc_offset_seconds : 8 * 3600) * 1000
  const nowTime = new Date(Date.now() + offsetMs).toISOString().slice(0, 13) + ':00'
  let nowIdx = 0
  for (let i = 0; i < times.length; i++) if (times[i] <= nowTime) nowIdx = i
  const start = nowIdx - GRID_NOW_IDX
  if (start < 0 || start + GRID_HOURS > times.length) throw new Error('Not enough hourly range for grid window')

  const pick = (loc: any, field: string): (number | null)[] => {
    const arr: unknown[] = loc?.hourly?.[field] ?? []
    return Array.from({ length: GRID_HOURS }, (_, k) => {
      const v = arr[start + k]
      return typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null
    })
  }
  return {
    fetchedAt: new Date().toISOString(), nowTime, lats: REGION_LATS, lons: REGION_LONS,
    series: {
      rain: locs.map(l => pick(l, 'precipitation')), temp: locs.map(l => pick(l, 'temperature_2m')),
      wind: locs.map(l => pick(l, 'wind_speed_10m')), dir: locs.map(l => pick(l, 'wind_direction_10m')),
      cloud: locs.map(l => pick(l, 'cloud_cover')), rh: locs.map(l => pick(l, 'relative_humidity_2m')),
      vis: [],
    },
  }
}

export async function getWeatherRegion(): Promise<WeatherGrid> {
  if (!cache) cache = diskGet<WeatherGrid>('region-ecmwf')      // survives a server reload
  if (cache && Date.now() - cache.at < TTL_MS) return cache.data
  if (!inflight) {
    inflight = fetchRegion()
      .then(data => { cache = { at: Date.now(), data }; diskSet('region-ecmwf', cache.at, data); return data })
      .catch(err => { if (cache) return cache.data; throw err })     // serve the last good grid rather than failing
      .finally(() => { inflight = null })
  }
  return inflight
}
