import { diskGet, diskSet } from './diskCache'
import { fetchGauges, withGauge } from './jpsRain'
import { fetchOpenMeteo } from './openMeteo'
import type { GaugeReading, RainReason, StationRisk } from './stationRisk'
import { STATION_LIST } from './stations'

// The risk level of the dashboard (EXPERIMENTAL): the chance of extreme rain in the next 24 h and how much rain already fell,
// recomputed every 2 hours (services/ml/rain_level.py).
// Server-side only. Forecasts are ECMWF IFS through Open-Meteo. What already fell is read from a JPS gauge for the level
// now, with ECMWF when the gauge cannot be used; levels for the days ahead are all ECMWF. The model was trained on ECMWF
// rain only, so levels from gauge rain have not been validated.
// The model uses the mean forecast of a region, so every site is fetched and scored in one go.

const BACKEND = process.env.WEATHER_RF_URL ?? 'http://127.0.0.1:8000'
const WEATHER_TTL_MS = 30 * 60 * 1000
const LEVEL_TTL_MS = 10 * 60 * 1000

interface Hourly { time: string[]; [variable: string]: (number | null)[] | string[] }
interface Weather { past: Hourly[]; fc: Hourly[]; fetchedAt: string }
type Site = { ok: false } | ({ ok: true; level: StationRisk['level']; outlook?: { date: string; level: StationRisk['level'] | null }[] } & Omit<RainReason, 'at'>)
interface Reply { at: string; sites: Record<string, Site> }

const FC = 'precipitation_previous_day1,precipitation_previous_day2'

async function fetchWeather(): Promise<Weather> {
  // One day more than the 24 h needed: weather stored just before midnight must still reach 24 h ahead just after it.
  const key = `rain-level-3h-v2:${STATION_LIST.map(s => `${s.lat},${s.lon}`).join(';')}`
  const hit = diskGet<Weather>(key)
  if (hit && Date.now() - hit.at < WEATHER_TTL_MS) return hit.data
  const where = `latitude=${STATION_LIST.map(s => s.lat).join(',')}&longitude=${STATION_LIST.map(s => s.lon).join(',')}&timezone=Asia%2FKuala_Lumpur`
  const [past, fc] = await Promise.all([
    fetchOpenMeteo(`https://api.open-meteo.com/v1/forecast?${where}&hourly=precipitation&models=ecmwf_ifs&past_days=33&forecast_days=6`),
    fetchOpenMeteo(`https://previous-runs-api.open-meteo.com/v1/forecast?${where}&hourly=${FC}&models=ecmwf_ifs025&past_days=3&forecast_days=3`),
  ])
  if (past?.length !== STATION_LIST.length || fc?.length !== STATION_LIST.length) throw new Error('Open-Meteo did not answer for every site')
  const data = { past: past.map((x: any) => x.hourly), fc: fc.map((x: any) => x.hourly), fetchedAt: new Date().toISOString() }
  diskSet(key, Date.now(), data)
  return data
}

/** Calendar-day rain (mm) for each date; null when an hour is missing. */
export function dailyRain(h: Hourly, dates: string[]): { date: string; rainDay: number | null }[] {
  const rain = h.precipitation as (number | null)[]
  return dates.map(date => {
    const hours = h.time.flatMap((t, i) => t.startsWith(date) ? [rain[i]] : [])
    const whole = hours.length === 24 && hours.every(v => typeof v === 'number')
    return { date, rainDay: whole ? Math.round((hours as number[]).reduce((x, y) => x + y, 0) * 10) / 10 : null }
  })
}

/** Level now from the run with gauge rain, days ahead from the run with model rain only.
 *  `gauges` holds the sites whose gauge is usable. */
export function withGaugeLevels(model: Reply, measured: Reply, gauges: Record<string, GaugeReading>): Reply {
  const sites = Object.fromEntries(Object.entries(model.sites).map(([id, plain]) => {
    const own = measured.sites[id], gauge = gauges[id]
    return [id, gauge && own?.ok && plain.ok ? { ...own, outlook: plain.outlook, gauge } : plain]
  }))
  return { at: model.at, sites }
}

/** Model answer -> what the dashboard shows. A site without a level is left out, so the caller can use its fallback.
 *  Days ahead carry an estimate, marked as such: in tests about half of the High days one or two days ahead were missed. */
export function toStationRisks(reply: Reply, rain: Record<string, { date: string; rainDay: number | null }[]>): Record<string, StationRisk> {
  const out: Record<string, StationRisk> = {}
  for (const [id, s] of Object.entries(reply.sites)) {
    if (!s.ok) continue
    const { ok: _ok, level, outlook, ...reason } = s
    const days = rain[id] ?? []
    out[id] = {
      level, rainDay: days[0]?.rainDay ?? null, basis: 'risk model', rain: { at: reply.at, ...reason },
      next: days.map((d, i) => i === 0 ? { ...d, level } : { ...d, level: outlook?.find(o => o.date === d.date)?.level ?? null, estimate: true }),
    }
  }
  return out
}

async function levelsFor(past: Hourly[], fc: Hourly[], now: string): Promise<Reply> {
  const r = await fetch(`${BACKEND}/rain-level`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      sites: Object.fromEntries(STATION_LIST.map((s, i) => [s.id, { region: s.region, past: past[i], fc: fc[i] }])),
      now,
    }),
  })
  if (!r.ok) throw new Error(`Backend responded ${r.status}`)
  return r.json()
}

async function compute(): Promise<Record<string, StationRisk>> {
  const w = await fetchWeather()
  const local = Date.now() + 8 * 3600 * 1000                     // Malaysian time
  const now = new Date(local).toISOString().slice(0, 16)
  const readings = await fetchGauges(STATION_LIST.flatMap(s => s.jps ? [s.jps] : []), now)

  const gauges: Record<string, GaugeReading> = {}
  const past = STATION_LIST.map((s, i) => {
    const gauge = s.jps ? readings[s.jps] : null
    const measured = withGauge(w.past[i], gauge, now)
    if (s.jps && gauge && measured) gauges[s.id] = { id: s.jps, at: gauge.last, lastHour: gauge.lastHour }
    return measured ?? w.past[i]
  })

  const [model, measured] = await Promise.all([levelsFor(w.past, w.fc, now), levelsFor(past, w.fc, now)])
  const dates = Array.from({ length: 5 }, (_, k) => new Date(local + k * 86400000).toISOString().slice(0, 10))
  // Today's total is measured so far plus the forecast for the rest of the day; later days are unchanged.
  return toStationRisks(withGaugeLevels(model, measured, gauges), Object.fromEntries(STATION_LIST.map((s, i) => [s.id, dailyRain(past[i], dates)])))
}

let cached: { at: number; data: Promise<Record<string, StationRisk>> } | null = null

/** Level of every site; one computation is shared by all callers for 10 minutes. */
export function fetchRainLevels(): Promise<Record<string, StationRisk>> {
  if (!cached || Date.now() - cached.at > LEVEL_TTL_MS) {
    const mine = { at: Date.now(), data: compute() }
    cached = mine
    mine.data.catch(() => { if (cached === mine) cached = null })          // a failure is not kept
  }
  return cached.data
}
