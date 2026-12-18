import { NextResponse } from 'next/server'
import { getStationMeta } from '@/lib/parseCSV'
import { STATION_LIST } from '@/lib/stations'
import { awaitingStationMeta } from '@/lib/awaitingGnss'

export async function GET() {
  // Every station is listed; one with no ground movement records yet says awaitingGnss instead of being dropped
  const stations = STATION_LIST.map(def => getStationMeta(def.id) ?? { ...awaitingStationMeta(def), awaitingGnss: true as const })
  return NextResponse.json({ stations, updatedAt: new Date().toISOString() })
}
