import { getStationForecast } from './openMeteo'

// EXPERIMENTAL weather risk model (5 calendar days). Server-side only.
// Takes ~8 past days + forecast (Open-Meteo, via lib/openMeteo.ts) and lets the FastAPI backend
// (services/ml/server.py POST /weather-risk) compute features + risk level per day.
/** The values the model was given for a day. Rain and soil: higher of that day and the day before. Temp and humidity: mean of both. */
export interface RfFeatures { r1d: number; r3d: number; r7d: number; soil_7d: number; temp: number; rh: number }

export interface RfDay {
  date: string                       // 'YYYY-MM-DD' (local)
  ok: boolean
  level?: 'LOW' | 'MEDIUM' | 'HIGH'
  score?: number
  rainDay?: number | null            // calendar-day rain (mm) used by the model
  features?: RfFeatures
}
export interface RfPayload { days: RfDay[] }

const BACKEND = process.env.WEATHER_RF_URL ?? 'http://127.0.0.1:8000'

const RF_TTL_MS = 10 * 60 * 1000
const rfCache = new Map<string, { at: number; data: RfPayload }>()

/** Risk-model level for today and the next 4 days at a point. Cached 10 min so every card shares one answer. */
export async function fetchRfDays(lat: number, lon: number): Promise<RfPayload> {
  const key = `${lat},${lon}`
  const hit = rfCache.get(key)
  if (hit && Date.now() - hit.at < RF_TTL_MS) return hit.data
  const data = await computeRfDays(lat, lon)
  rfCache.set(key, { at: Date.now(), data })
  return data
}

async function computeRfDays(lat: number, lon: number): Promise<RfPayload> {
  const om = await getStationForecast(lat, lon)    // same request the weather panels use (cached 30 min, with retry)
  const h = om?.hourly
  if (!h?.time?.length) throw new Error('Open-Meteo returned no hourly data')

  // local "today" (UTC+8) and the next 4 days
  const base = Date.now() + 8 * 3600 * 1000
  const targets = Array.from({ length: 5 }, (_, k) => new Date(base + k * 86400000).toISOString().slice(0, 10))

  const r = await fetch(`${BACKEND}/weather-risk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      times: h.time, rain: h.precipitation, temp: h.temperature_2m,
      rh: h.relative_humidity_2m, soil: h.soil_moisture_0_to_7cm, target_dates: targets,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) throw new Error(`Backend responded ${r.status}`)
  const j = await r.json()
  return {
    days: (j.days ?? []).map((d: any): RfDay => ({
      date: d.date, ok: !!d.ok, level: d.level, score: d.score, rainDay: d.rain_day, features: d.features,
    })),
  }
}
