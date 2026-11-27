import { NextResponse } from 'next/server'
import { STATION_LIST } from '@/lib/stations'
import { parseStationCSV } from '@/lib/parseCSV'
import { getRecentDailyRain } from '@/lib/openMeteo'
import { fetchStationWeather } from '@/lib/weather'
import { rainTotal } from '@/lib/rainOutlook'
import { rainWindow } from '@/lib/reportSummary'
import { isRecentRecord } from '@/lib/movementAge'
import type { StationRain } from '@/lib/stationCompare'

export const dynamic = 'force-dynamic'

// Rain figures and ground movement record age for every station (dashboard list, station comparison).
// A figure that cannot be computed is null.
export async function GET() {
  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
  const entries = await Promise.all(STATION_LIST.map(async (s): Promise<[string, StationRain]> => {
    const [next24, week] = await Promise.all([
      fetchStationWeather(s.id, s.lat, s.lon).then(w => rainTotal(w.forecast, 24)).catch(() => null),
      getRecentDailyRain(s.lat, s.lon, 30).then(r => rainWindow(r.daily, today, 7)).catch(() => null),
    ])
    const rows = parseStationCSV(s.id)
    const movementEnd = rows[rows.length - 1]?.date ?? ''
    return [s.id, { next24, last7: week?.total ?? null, daily: week?.days ?? [], movementEnd, movementIsRecent: !!movementEnd && isRecentRecord(movementEnd) }]
  }))
  return NextResponse.json({ stations: Object.fromEntries(entries) })
}
