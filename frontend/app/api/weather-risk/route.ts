import { NextResponse } from 'next/server'
import { STATION_LIST } from '@/lib/stations'
import { fetchRfDays } from '@/lib/weatherRf'
import { fetchStationWeather } from '@/lib/weather'
import type { StationRisk } from '@/lib/stationRisk'

// Weather risk for every station in one call: the risk model level for today and the next 4 days.
// If the model is unreachable for a station, the old rain rule (20/50 mm per 24 h) is used instead and flagged in `basis`.
export async function GET() {
  const entries = await Promise.all(STATION_LIST.map(async (s): Promise<[string, StationRisk | null]> => {
    try {
      const rf = await fetchRfDays(s.lat, s.lon)
      const today = rf.days[0]
      if (today?.ok && today.level) {
        return [s.id, {
          level: today.level, score: today.score ?? null, rainDay: today.rainDay ?? null, basis: 'risk model',
          next: rf.days.map(d => ({ date: d.date, level: d.ok && d.level ? d.level : null, rainDay: d.rainDay ?? null })),
        }]
      }
    } catch (e) { console.error('[weather-risk model]', s.id, e) }
    try {
      const w = await fetchStationWeather(s.id, s.lat, s.lon)
      if (w.weatherRisk) {
        return [s.id, {
          level: w.weatherRisk, score: null, rainDay: w.days[0]?.rain24 ?? null, basis: 'rain rule',
          next: w.days.map(d => ({ date: d.label, level: d.risk, rainDay: d.rain24 })),
        }]
      }
    } catch (e) { console.error('[weather-risk rule]', s.id, e) }
    return [s.id, null]
  }))
  return NextResponse.json({ stations: Object.fromEntries(entries.filter(([, v]) => v)), updatedAt: new Date().toISOString() })
}
