import { NextResponse } from 'next/server'
import { STATION_COORDS } from '@/lib/parseCSV'
import { fetchRfDays } from '@/lib/weatherRf'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = params.id.toUpperCase()
  const c = STATION_COORDS[id]
  if (!c) return NextResponse.json({ error: 'Station not found' }, { status: 404 })
  try {
    return NextResponse.json(await fetchRfDays(c.lat, c.lon))
  } catch (e) {
    console.error('[weather-rf]', id, e)
    return NextResponse.json({ error: 'Risk model unavailable' }, { status: 502 })
  }
}
