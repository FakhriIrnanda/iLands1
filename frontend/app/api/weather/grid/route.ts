import { NextResponse } from 'next/server'
import { getWeatherGrid } from '@/lib/weatherGrid'

// Live data: run on each request only, never at build time
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await getWeatherGrid())
  } catch (e) {
    console.error('[weather/grid]', e)
    return NextResponse.json({ error: 'Weather grid unavailable' }, { status: 502 })
  }
}
