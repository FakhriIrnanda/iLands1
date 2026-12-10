import type { StationDef } from './stations'
import type { StationRisk } from './stationRisk'
import { fetchRfDays } from './weatherRf'
import { fetchStationWeather } from './weather'
import { getActiveEvent } from './simState'
import { fakeRisk, SCENARIO_LEVEL } from './riskSimFake'

// Server only. Weather risk for one station: the risk model level for today and the next 4 days.
// If the model is unreachable, the old rain rule (20/50 mm per 24 h) is used instead and flagged in `basis`.
// Used by both /api/weather-risk (dashboard, station page) and the report, so they always agree.
export async function getStationRisk(s: StationDef): Promise<StationRisk | null> {
  const real = await realStationRisk(s)
  const sim = getActiveEvent(s.id)                  // a simulation (control at the bottom left) overrides the real level
  return sim ? fakeRisk(SCENARIO_LEVEL[sim.type], real) : real
}

async function realStationRisk(s: StationDef): Promise<StationRisk | null> {
  try {
    const rf = await fetchRfDays(s.lat, s.lon)
    const today = rf.days[0]
    if (today?.ok && today.level) {
      return {
        level: today.level, score: today.score ?? null, rainDay: today.rainDay ?? null, basis: 'risk model', features: today.features ?? null,
        next: rf.days.map(d => ({ date: d.date, level: d.ok && d.level ? d.level : null, rainDay: d.rainDay ?? null })),
      }
    }
  } catch (e) { console.error('[weather-risk model]', s.id, e) }
  try {
    const w = await fetchStationWeather(s.id, s.lat, s.lon)
    if (w.weatherRisk) {
      return {
        level: w.weatherRisk, score: null, rainDay: w.days[0]?.rain24 ?? null, basis: 'rain rule', features: null,
        next: w.days.map(d => ({ date: d.label, level: d.risk, rainDay: d.rain24 })),
      }
    }
  } catch (e) { console.error('[weather-risk rule]', s.id, e) }
  return null
}
