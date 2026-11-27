import { NextResponse } from 'next/server'
import { STATION_LIST } from '@/lib/stations'
import { getStationRisk } from '@/lib/stationRiskServer'
import type { StationRisk } from '@/lib/stationRisk'

// Live data: run on each request only, never at build time
export const dynamic = 'force-dynamic'

// Weather risk for every station in one call (see lib/stationRiskServer.ts).
export async function GET() {
  const entries = await Promise.all(STATION_LIST.map(async (s): Promise<[string, StationRisk | null]> => [s.id, await getStationRisk(s)]))
  return NextResponse.json({ stations: Object.fromEntries(entries.filter(([, v]) => v)), updatedAt: new Date().toISOString() })
}
