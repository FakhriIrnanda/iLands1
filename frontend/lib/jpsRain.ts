import { diskGet, diskSet } from './diskCache'

// Server only. Rain measured by JPS gauges (publicinfobanjir.water.gov.my), used for what already fell; forecasts stay ECMWF.
// Not an official API: the address is the one the site's own station graphs use, and it can change without notice.
// A gauge that is silent, has too many gaps or looks broken is not used, so the site falls back to ECMWF rain.
// All times are Malaysian local time, 'YYYY-MM-DDTHH:mm'.

const URL_HISTORY = 'https://publicinfobanjir.water.gov.my/wp-content/themes/enlighten/query/searchresultrainfalldthourlylead.php'
const HOUR = 3600_000, DAY = 24 * HOUR
const HISTORY_DAYS = 35                 // the model needs 30 days
const TTL_MS = 10 * 60 * 1000
const FULL_EVERY_MS = DAY               // otherwise only yesterday and today are asked again
const STALE_AFTER_MS = 3 * HOUR
const MIN_COVERAGE = 0.9                // share of the last 30 days that must have readings
const WET_WEEK_MM = 30                  // a gauge with no rain at all while ECMWF has this much in 7 days is not believed
const AT_ONCE = 6
const WAIT_MS = 10000
const RETRY_AFTER_MS = 5 * 60 * 1000     // after a failure a station is left alone, so JPS being down does not hold up pages and reports

const failedAt = new Map<string, number>()

export interface Gauge {
  hours: Record<string, number>         // hour h holds the rain of the hour before h, like Open-Meteo
  last: string                          // time of the newest reading
  lastHour: number                      // mm in the 60 minutes up to `last`
}
interface Past { time: string[]; [variable: string]: (number | null)[] | string[] }

const ms = (t: string) => Date.parse(`${t}Z`)
const iso = (t: number) => new Date(t).toISOString().slice(0, 16)
const round = (v: number) => Math.round(v * 100) / 100

export function toGauge(rows: { dt: string; raw: unknown }[]): Gauge | null {
  const readings = rows.flatMap(r => {
    const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)/.exec(r.dt)
    return m && typeof r.raw === 'number' && r.raw >= 0 ? [{ t: ms(`${m[3]}-${m[2]}-${m[1]}T${m[4]}`), mm: r.raw }] : []
  })
  if (!readings.length) return null
  const last = Math.max(...readings.map(r => r.t))
  const hours: Record<string, number> = {}
  let lastHour = 0
  for (const { t, mm } of readings) {
    const h = iso(Math.ceil(t / HOUR) * HOUR)
    hours[h] = round((hours[h] ?? 0) + mm)
    if (t > last - HOUR) lastHour += mm
  }
  return { hours, last: iso(last), lastHour: round(lastHour) }
}

/** `fresh` was asked from `from`, so its first hour holds only one reading: the old value of that hour is kept. */
export function mergeGauge(old: Gauge, fresh: Gauge, from: string): Gauge {
  const hours = { ...old.hours }
  for (const [h, mm] of Object.entries(fresh.hours)) if (h !== from) hours[h] = mm
  const oldest = iso(ms(fresh.last) - (HISTORY_DAYS + 1) * DAY)
  for (const h of Object.keys(hours)) if (h < oldest) delete hours[h]
  return { ...fresh, hours }
}

/** The model's past rain with the gauge's in place of it; null when the gauge should not be used. */
export function withGauge<P extends Past>(past: P, gauge: Gauge | null, now: string): P | null {
  if (!gauge || ms(now) - ms(gauge.last) > STALE_AFTER_MS) return null
  const end = Math.floor(ms(gauge.last) / HOUR) * HOUR
  let have = 0, week = 0
  for (let k = 0; k < 720; k++) {
    const mm = gauge.hours[iso(end - k * HOUR)]
    if (mm === undefined) continue
    have++
    if (k < 168) week += mm
  }
  if (have < 720 * MIN_COVERAGE) return null
  const model = past.precipitation as (number | null)[]
  const modelWeek = past.time.reduce((a, t, i) => ms(t) > end - 7 * DAY && ms(t) <= end ? a + (model[i] ?? 0) : a, 0)
  if (week === 0 && modelWeek >= WET_WEEK_MM) return null
  return { ...past, precipitation: past.time.map((t, i) => t <= gauge.last && gauge.hours[t] !== undefined ? gauge.hours[t] : model[i]) }
}

async function ask(station: string, from: string, to: string): Promise<Gauge | null> {
  const dmy = (t: string) => `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)} ${t.slice(11, 16)}`
  const query = new URLSearchParams({ extra: '', station, from: dmy(from), to: dmy(to), datafreq: '60' })
  const r = await fetch(`${URL_HISTORY}?${query}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) })
  if (!r.ok) throw new Error(`JPS responded ${r.status}`)
  return toGauge((await r.json()).values)          // a station that is off answers with text that is not JSON
}

async function fetchGauge(station: string, now: string): Promise<Gauge | null> {
  const key = `jps-v1:${station}`
  const hit = diskGet<{ gauge: Gauge; fullAt: number }>(key)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data.gauge
  if (Date.now() - (failedAt.get(station) ?? 0) < RETRY_AFTER_MS) return hit?.data.gauge ?? null
  const full = !hit || Date.now() - hit.data.fullAt > FULL_EVERY_MS
  const from = `${iso(ms(now) - (full ? HISTORY_DAYS : 1) * DAY).slice(0, 10)}T00:00`
  try {
    const fresh = await ask(station, from, now)
    if (!fresh) return hit?.data.gauge ?? null
    const gauge = full ? fresh : mergeGauge(hit.data.gauge, fresh, from)
    diskSet(key, Date.now(), { gauge, fullAt: full ? Date.now() : hit.data.fullAt })
    return gauge
  } catch (e) {
    console.error('[jps gauge]', station, e)
    failedAt.set(station, Date.now())
    return hit?.data.gauge ?? null                  // too old a reading is turned down by withGauge
  }
}

/** Readings of several stations, a few at a time; a station that cannot be read is null. */
export async function fetchGauges(stations: string[], now: string): Promise<Record<string, Gauge | null>> {
  const ids = Array.from(new Set(stations)), out: Record<string, Gauge | null> = {}
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    await Promise.all(ids.slice(i, i + AT_ONCE).map(async id => { out[id] = await fetchGauge(id, now) }))
  }
  return out
}
