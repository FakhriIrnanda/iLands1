import { STATION_LIST, type StationDef } from './stations'
import { buildDailyReport, type DailyReport, type SiteInput } from './dailyReport'
import { fetchStationWeather } from './weather'
import { getStationRisk } from './stationRiskServer'
import { getLatestReading } from './dataAdapter'
import type { WeatherPayload } from './weatherTypes'
import type { StationRisk } from './stationRisk'

// Server only. Gathers what the daily report needs for every station, reusing the helpers the dashboard already uses
// (one cached Open-Meteo request per site), and hands it to the pure builder in lib/dailyReport.ts.
// One failing site never stops the report: its feed is reported as offline and the others carry on.

export interface CollectDeps {
  weather: (def: StationDef) => Promise<WeatherPayload>
  risk: (def: StationDef) => Promise<StationRisk | null>
  gnssLast: (def: StationDef) => Promise<{ at: string | null; anomaly: boolean }>
}

const defaultDeps: CollectDeps = {
  weather: def => fetchStationWeather(def.id, def.lat, def.lon),
  risk: def => getStationRisk(def),
  gnssLast: async def => {
    const r = await getLatestReading(def.id)             // null = no reading yet (works in csv and live mode)
    return r ? { at: r.timestamp, anomaly: r.anomaly === 'YES' } : { at: null, anomaly: false }
  },
}

export async function collectDailyReport(now: Date = new Date(), deps: CollectDeps = defaultDeps): Promise<DailyReport> {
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
    }
  }))
  return buildDailyReport(inputs, now)
}
