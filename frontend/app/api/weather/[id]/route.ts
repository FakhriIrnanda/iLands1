import { NextResponse } from 'next/server'
import { STATION_COORDS } from '@/lib/parseCSV'
import { fetchStationWeather } from '@/lib/weather'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = params.id.toUpperCase()
  const c = STATION_COORDS[id]
  if (!c) return NextResponse.json({ error: 'Station not found' }, { status: 404 })

  try {
    const payload = await fetchStationWeather(id, c.lat, c.lon)
    return NextResponse.json(payload)
  } catch (e) {
    console.error('[weather]', id, e)
    return NextResponse.json({ error: 'Weather service unavailable' }, { status: 502 })
  }
}
