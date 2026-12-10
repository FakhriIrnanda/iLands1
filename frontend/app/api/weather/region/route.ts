import { NextResponse } from 'next/server'
import { getWeatherRegion } from '@/lib/weatherRegion'

// Live data: run on each request only, never at build time
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await getWeatherRegion())
  } catch (e) {
    console.error('[weather/region]', e)
    return NextResponse.json({ error: 'Regional weather grid unavailable' }, { status: 502 })
  }
}
