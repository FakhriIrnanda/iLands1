// Server-side only. The one place that talks to Open-Meteo.
//
//  * getStationForecast(lat, lon): hourly weather + soil moisture for a point (8 past days + 7 forecast days).
//    Used by BOTH the weather panels (lib/weather.ts) and the risk model (lib/weatherRf.ts), so one station
//    costs one upstream request and the two always show the same numbers.
//  * fetchOpenMeteo(url): GET with retries, because the connection to Open-Meteo sometimes times out.
//
// Responses are cached in memory and in a file cache (lib/diskCache.ts, so a server reload does not refetch) for 30 min
// per coordinate, concurrent callers share one in-flight request, and the last good response is reused if Open-Meteo fails.

import { diskGet, diskSet } from './diskCache'

const TTL_MS = 30 * 60 * 1000

/** Memory first, then the file cache (which survives a server reload); a file hit is copied into memory. */
function warm<T>(mem: Map<string, { at: number; data: T }>, key: string, diskKey: string): { at: number; data: T } | undefined {
  const m = mem.get(key)
  if (m) return m
  const d = diskGet<T>(diskKey)
  if (d) mem.set(key, d)
  return d ?? undefined
}

const HOURLY = [
  'temperature_2m', 'relative_humidity_2m', 'precipitation',
  'wind_speed_10m', 'wind_direction_10m', 'visibility',
  'soil_moisture_0_to_7cm',
].join(',')

/** GET a JSON document from Open-Meteo, retrying on connection errors, timeouts, 429 and 5xx. */
export async function fetchOpenMeteo(url: string, timeoutMs = 30000, attempts = 4): Promise<any> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    let retryable = true
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
      if (res.ok) return await res.json()
      lastErr = new Error(`Open-Meteo responded ${res.status}`)
      retryable = res.status === 429 || res.status >= 500      // other 4xx: a bad request will not fix itself
    } catch (e) {
      lastErr = e                                              // connection error or timeout: try again
    }
    if (!retryable) throw lastErr
    if (i < attempts - 1) await new Promise(r => setTimeout(r, 500 * (i + 1)))
  }
  throw lastErr
}

const cache = new Map<string, { at: number; data: any }>()
const inflight = new Map<string, Promise<any>>()

export async function getStationForecast(lat: number, lon: number): Promise<any> {
  const key = `${lat},${lon}`
  const hit = warm(cache, key, `forecast:${key}`)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data

  let p = inflight.get(key)
  if (!p) {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&hourly=${HOURLY}&wind_speed_unit=ms&timezone=Asia%2FKuala_Lumpur` +
      `&past_days=8&forecast_days=7`
    p = fetchOpenMeteo(url)
      .then(data => { data.__fetchedAt = new Date().toISOString(); const at = Date.now(); cache.set(key, { at, data }); diskSet(`forecast:${key}`, at, data); return data })   // keep the real download time
      .catch(err => {
        if (hit) return hit.data          // serve the last good response rather than failing
        throw err
      })
      .finally(() => { inflight.delete(key) })
    inflight.set(key, p)
  }
  return p
}

// ─── Rain helpers (replace the simulated rainfall that used to feed the AI cards and detail charts) ───────────

/** Rain over the last 24 h and last 7 days up to "now" (mm), from the same hourly data as the weather panels. */
export async function getRecentRain(lat: number, lon: number): Promise<{ rain24: number; rain7d: number; fetchedAt: string }> {
  const j = await getStationForecast(lat, lon)
  const times: string[] = j?.hourly?.time ?? []
  const rain: (number | null)[] = j?.hourly?.precipitation ?? []
  if (!times.length) throw new Error('Open-Meteo returned no hourly data')
  const offsetMs = (typeof j.utc_offset_seconds === 'number' ? j.utc_offset_seconds : 8 * 3600) * 1000
  const nowTime = new Date(Date.now() + offsetMs).toISOString().slice(0, 13) + ':00'
  let nowIdx = 0
  for (let i = 0; i < times.length; i++) if (times[i] <= nowTime) nowIdx = i
  const sum = (hours: number) => {
    let s = 0
    for (let i = Math.max(0, nowIdx - hours + 1); i <= nowIdx; i++) s += typeof rain[i] === 'number' ? (rain[i] as number) : 0
    return Math.round(s * 10) / 10
  }
  return { rain24: sum(24), rain7d: sum(168), fetchedAt: j.__fetchedAt ?? new Date().toISOString() }
}

const ARCHIVE_TTL_MS = 24 * 60 * 60 * 1000          // historical data does not change
const archiveCache = new Map<string, { at: number; data: Record<string, number> }>()
const archiveInflight = new Map<string, Promise<Record<string, number>>>()

/** Daily rain (mm) per date 'YYYY-MM-DD' for a past date range, from the ERA5-based Open-Meteo archive
 *  (the same product the risk model was trained on). Used where rain has to line up with GNSS dates. */
export async function getDailyRainArchive(lat: number, lon: number, start: string, end: string): Promise<Record<string, number>> {
  const key = `${lat},${lon},${start},${end}`
  const hit = warm(archiveCache, key, `archive:${key}`)
  if (hit && Date.now() - hit.at < ARCHIVE_TTL_MS) return hit.data
  let p = archiveInflight.get(key)
  if (!p) {
    const url =
      `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
      `&start_date=${start}&end_date=${end}&daily=precipitation_sum&timezone=Asia%2FKuala_Lumpur&models=era5_seamless`
    p = fetchOpenMeteo(url, 60000)
      .then(j => {
        const out: Record<string, number> = {}
        const t: string[] = j?.daily?.time ?? []
        const v: (number | null)[] = j?.daily?.precipitation_sum ?? []
        t.forEach((d, i) => { out[d] = typeof v[i] === 'number' ? (v[i] as number) : 0 })
        if (!t.length) throw new Error('Open-Meteo archive returned no daily data')
        const at = Date.now()
        archiveCache.set(key, { at, data: out }); diskSet(`archive:${key}`, at, out)
        return out
      })
      .catch(err => { if (hit) return hit.data; throw err })
      .finally(() => { archiveInflight.delete(key) })
    archiveInflight.set(key, p)
  }
  return p
}

/** Daily rain (mm) for the last `days` days up to and including today, from the live Open-Meteo forecast API.
 *  Today's value is the whole calendar day (rain so far plus what is still forecast), the same convention as the risk model panel. */
const recentDailyCache = new Map<string, { at: number; data: { daily: { date: string; rain: number }[]; fetchedAt: string } }>()
const recentDailyInflight = new Map<string, Promise<{ daily: { date: string; rain: number }[]; fetchedAt: string }>>()

export async function getRecentDailyRain(lat: number, lon: number, days = 30): Promise<{ daily: { date: string; rain: number }[]; fetchedAt: string }> {
  const key = `${lat},${lon},${days}`
  const hit = warm(recentDailyCache, key, `recent-daily:${key}`)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data
  let p = recentDailyInflight.get(key)
  if (!p) {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&daily=precipitation_sum&timezone=Asia%2FKuala_Lumpur&past_days=${days}&forecast_days=1`
    p = fetchOpenMeteo(url)
      .then(j => {
        const t: string[] = j?.daily?.time ?? []
        const v: (number | null)[] = j?.daily?.precipitation_sum ?? []
        if (!t.length) throw new Error('Open-Meteo returned no daily data')
        const data = { daily: t.map((d, i) => ({ date: d, rain: typeof v[i] === 'number' ? Math.round((v[i] as number) * 10) / 10 : 0 })), fetchedAt: new Date().toISOString() }
        const at = Date.now()
        recentDailyCache.set(key, { at, data }); diskSet(`recent-daily:${key}`, at, data)
        return data
      })
      .catch(err => { if (hit) return hit.data; throw err })
      .finally(() => { recentDailyInflight.delete(key) })
    recentDailyInflight.set(key, p)
  }
  return p
}
