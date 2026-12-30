import { STATION_LIST, type StationDef } from './stations'
import { buildDailyReport, type DailyReport, type SiteInput } from './dailyReport'
import { fetchStationWeather } from './weather'
import { getStationRisk } from './stationRiskServer'
import { getLatestReading } from './dataAdapter'
import { fetchGauges } from './jpsRain'
import type { WeatherPayload } from './weatherTypes'
import type { StationRisk } from './stationRisk'

// Server only. Gathers what the daily report needs for every station, reusing the helpers the dashboard already uses
// (one cached Open-Meteo request per site), and hands it to the pure builder in lib/dailyReport.ts.
// One failing site never stops the report: its feed is reported as offline and the others carry on.

export interface CollectDeps {
  weather: (def: StationDef) => Promise<WeatherPayload>
  risk: (def: StationDef) => Promise<StationRisk | null>
  gnssLast: (def: StationDef) => Promise<{ at: string | null; anomaly: boolean }>
  gauges: (now: Date) => Promise<Record<string, Record<string, number> | null>>   // rain per hour, by station id
}

const defaultDeps: CollectDeps = {
  weather: def => fetchStationWeather(def.id, def.lat, def.lon),
  risk: def => getStationRisk(def),
  gnssLast: async def => {
    const r = await getLatestReading(def.id)             // null = no reading yet (works in csv and live mode)
    return r ? { at: r.timestamp, anomaly: r.anomaly === 'YES' } : { at: null, anomaly: false }
  },
  gauges: async now => {
    const local = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16)
    const readings = await fetchGauges(STATION_LIST.flatMap(s => s.jps ? [s.jps] : []), local)
    return Object.fromEntries(STATION_LIST.map(s => [s.id, (s.jps && readings[s.jps]?.hours) || null]))
  },
}

export async function collectDailyReport(now: Date = new Date(), deps: CollectDeps = defaultDeps): Promise<DailyReport> {
  // Read first: the risk levels below then find the readings already there.
  const gauges = await deps.gauges(now).catch(e => { console.error('[daily-report] gauges', e); return {} as Awaited<ReturnType<CollectDeps['gauges']>> })
  const inputs: SiteInput[] = await Promise.all(STATION_LIST.map(async def => {
    const [w, r, g] = await Promise.allSettled([deps.weather(def), deps.risk(def), deps.gnssLast(def)])
    for (const [what, x] of [['weather', w], ['risk', r], ['gnss', g]] as const) {
      if (x.status === 'rejected') console.error('[daily-report]', def.id, what, x.reason)
    }
    const gnss = g.status === 'fulfilled' ? g.value : { at: null, anomaly: false }
    return {
      def,
      weather: w.status === 'fulfilled' ? w.value : null,
      risk: r.status === 'fulfilled' ? r.value : null,
      gnssLastAt: gnss.at, gnssAnomaly: gnss.anomaly,
      gaugeHours: gauges[def.id] ?? null,
    }
  }))
  return buildDailyReport(inputs, now)
}
