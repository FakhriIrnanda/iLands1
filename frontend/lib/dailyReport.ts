import type { StationDef } from './stations'
import type { WeatherPayload } from './weatherTypes'
import type { StationRisk } from './stationRisk'
import type { WxRisk } from './weatherRisk'
import { reasonLine } from './rainReason'
import { recapOf, type Recap } from './recap'
import type { Briefing } from './briefing'

// Daily report for every site. Pure: no fetch, no file access, no Date.now() (everything takes `now`).
// Weather leads; GNSS is shown separately and never changes the weather level. Missing data stays null:
// it is never turned into 0 or LOW.

export type Feed = 'OK' | 'STALE' | 'OFFLINE' | 'AWAITING'      // AWAITING = no GNSS reading received yet

// Assumed thresholds (none were given). Change here.
export const WEATHER_STALE_AFTER_MIN = 120
export const GNSS_STALE_AFTER_DAYS = 7           // same as MOVEMENT_MAX_AGE_DAYS in lib/movementAge.ts
export const GNSS_OFFLINE_AFTER_DAYS = 30

export interface SiteInput {
  def: Pick<StationDef, 'id' | 'name' | 'region' | 'approxCoords'>
  weather: WeatherPayload | null            // null = the fetch failed
  risk: StationRisk | null
  gnssLastAt: string | null                 // 'YYYY-MM-DD' or ISO of the newest GNSS reading; null = none yet
  gnssAnomaly: boolean
  gaugeHours?: Record<string, number> | null   // JPS rain per hour at this site's gauge
}

export interface ForecastWindow { lead: '+24h' | '+48h' | '+72h'; rainMm: number | null; level: WxRisk | null }

export interface HourlyPoint { t: string; rain: number | null; temp: number | null; forecast: boolean }   // t = local 'YYYY-MM-DDTHH:00'

export interface SiteReport {
  id: string; name: string; region: string; approxCoords: boolean
  weather: {
    feed: Feed; latestAt: string | null; ageMin: number | null          // latestAt = when the data was downloaded (ISO)
    now: { tempC: number | null; rhPct: number | null; windMs: number | null } | null
    rainPast24hMm: number | null; level: WxRisk | null; basis: 'risk model' | 'rain rule' | null
    forecast: ForecastWindow[]; gapHours: number
    reason?: string | null         // why the level is what it is, in words; absent in older snapshots
  }
  gnss: { feed: Feed; lastAt: string | null; ageDays: number | null }
  alerts: string[]
  hourly?: HourlyPoint[]      // past 24 h + next 72 h; absent in snapshots saved before this field existed
  recent?: Recap              // the hours before the report; absent in older snapshots
}

export interface DailyReport {
  date: string; generatedAt: string; sites: SiteReport[]
  counts: {
    total: number; byRegion: Record<string, number>
    weatherOk: number; weatherStale: number; weatherOffline: number
    gnssOk: number; gnssStale: number; gnssOffline: number; gnssAwaiting: number
  }
  gnssFeedNote: string | null               // one sentence about GNSS feeds that are not OK
  summary?: { text: string | null; note: string }   // AI summary written by the run job; absent in older snapshots
  briefing?: Briefing                                                   // calculated by the run job
}

const LEADS = ['+24h', '+48h', '+72h'] as const
const DAY_MS = 86400000
const round1 = (n: number) => Math.round(n * 10) / 10

/** 'YYYY-MM-DD' in Asia/Kuala_Lumpur (UTC+8), whatever the server timezone is. */
export function klDate(now: Date): string {
  return new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

export function classifyWeatherFeed(fetchedAt: string | null, now: Date): Feed {
  if (!fetchedAt) return 'OFFLINE'
  const t = Date.parse(fetchedAt)
  if (Number.isNaN(t)) return 'OFFLINE'
  return (now.getTime() - t) / 60000 > WEATHER_STALE_AFTER_MIN ? 'STALE' : 'OK'
}

export function classifyGnssFeed(lastAt: string | null, now: Date): Feed {
  if (!lastAt) return 'AWAITING'
  const t = Date.parse(lastAt)
  if (Number.isNaN(t)) return 'OFFLINE'
  const days = (now.getTime() - t) / DAY_MS
  return days > GNSS_OFFLINE_AFTER_DAYS ? 'OFFLINE' : days > GNSS_STALE_AFTER_DAYS ? 'STALE' : 'OK'
}

/** Hours with temperature or rain missing, over the past 24 h and the next 72 h. */
export function countGapHours(w: WeatherPayload): number {
  return [...w.past, ...w.forecast.slice(0, 72)].filter(h => h.temp == null || h.rain == null).length
}

function rainPast24h(w: WeatherPayload): number | null {
  const v = w.past.map(h => h.rain).filter((x): x is number => x != null)
  return v.length >= 12 ? round1(v.reduce((a, b) => a + b, 0)) : null      // fewer than half the hours: unavailable
}

function buildSite(inp: SiteInput, now: Date): SiteReport {
  const w = inp.weather
  const feed = w ? classifyWeatherFeed(w.fetchedAt, now) : 'OFFLINE'
  const ageMin = w ? Math.round((now.getTime() - Date.parse(w.fetchedAt)) / 60000) : null
  const level = inp.risk?.level ?? null
  const forecast: ForecastWindow[] = LEADS.map((lead, k) => ({
    lead, rainMm: w?.days[k]?.rain24 ?? null, level: inp.risk?.rain ? null : w?.days[k]?.risk ?? null,   // estimates for the days ahead are too weak for alerts
  }))
  const gapHours = w ? countGapHours(w) : 0
  const gnssFeed = classifyGnssFeed(inp.gnssLastAt, now)
  const gnssAge = inp.gnssLastAt && !Number.isNaN(Date.parse(inp.gnssLastAt))
    ? round1((now.getTime() - Date.parse(inp.gnssLastAt)) / DAY_MS) : null

  const alerts: string[] = []
  if (feed === 'OFFLINE') alerts.push('Weather feed offline: no weather data received')
  else if (feed === 'STALE') alerts.push(`Weather data is ${ageMin} min old (stale)`)
  if (feed !== 'OFFLINE' && level === null) alerts.push('Weather risk level unavailable: the model and the rain rule both failed. Do not read this as low')
  if (level === 'MEDIUM' || level === 'HIGH') alerts.push(`Weather risk ${level} now (${inp.risk!.basis})`)
  for (const f of forecast) if (f.level === 'MEDIUM' || f.level === 'HIGH') alerts.push(`${f.lead}: ${f.level} weather risk (${f.rainMm} mm rain)`)
  if (gapHours > 0) alerts.push(`${gapHours} hour${gapHours === 1 ? '' : 's'} of missing weather data in the past 24 h and next 72 h`)
  if (gnssFeed === 'OK' && inp.gnssAnomaly) alerts.push('GNSS anomaly flagged on the latest reading')

  return {
    id: inp.def.id, name: inp.def.name, region: inp.def.region, approxCoords: !!inp.def.approxCoords,
    weather: {
      feed, latestAt: w?.fetchedAt ?? null, ageMin,
      now: w?.current ? { tempC: w.current.temp, rhPct: w.current.rh, windMs: w.current.wind } : null,
      rainPast24hMm: w ? rainPast24h(w) : null,
      level, basis: inp.risk?.basis ?? null,
      forecast, gapHours,
      reason: inp.risk?.rain ? reasonLine(inp.risk.level, inp.risk.rain) : null,
    },
    gnss: { feed: gnssFeed, lastAt: inp.gnssLastAt, ageDays: gnssAge },
    alerts,
    recent: recapOf(now, {
      model: w?.past ?? [],
      gauge: inp.risk?.rain?.gauge ? inp.gaugeHours ?? null : null,     // only a gauge the level trusted
      steps: inp.risk?.rain?.steps ?? null,
      gaugeAt: inp.risk?.rain?.gauge?.at,
    }),
    hourly: w ? [
      ...w.past.map(h => ({ t: h.t, rain: h.rain, temp: h.temp, forecast: false })),
      ...w.forecast.slice(0, 72).map(h => ({ t: h.t, rain: h.rain, temp: h.temp, forecast: true })),
    ] : [],
  }
}

export function buildDailyReport(inputs: SiteInput[], now: Date): DailyReport {
  const sites = inputs.map(i => buildSite(i, now))
  const n = (pick: (s: SiteReport) => Feed, f: Feed) => sites.filter(s => pick(s) === f).length
  const wx = (f: Feed) => n(s => s.weather.feed, f)
  const gn = (f: Feed) => n(s => s.gnss.feed, f)
  const byRegion: Record<string, number> = {}
  for (const s of sites) byRegion[s.region] = (byRegion[s.region] ?? 0) + 1

  const counts = {
    total: sites.length, byRegion,
    weatherOk: wx('OK'), weatherStale: wx('STALE'), weatherOffline: wx('OFFLINE'),
    gnssOk: gn('OK'), gnssStale: gn('STALE'), gnssOffline: gn('OFFLINE'), gnssAwaiting: gn('AWAITING'),
  }
  const parts = [
    counts.gnssAwaiting && `${counts.gnssAwaiting} awaiting first data`,
    counts.gnssStale && `${counts.gnssStale} stale (no reading in ${GNSS_STALE_AFTER_DAYS} days)`,
    counts.gnssOffline && `${counts.gnssOffline} offline (no reading in ${GNSS_OFFLINE_AFTER_DAYS} days)`,
  ].filter(Boolean)
  return {
    date: klDate(now), generatedAt: now.toISOString(), sites, counts,
    gnssFeedNote: parts.length ? `GNSS: ${parts.join(', ')} of ${counts.total} sites` : null,
  }
}
