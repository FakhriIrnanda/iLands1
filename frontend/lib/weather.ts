import { classifyRain24h } from './weatherRisk'
import { getStationForecast } from './openMeteo'
import type { WeatherPayload, WxDay, WxHour } from './weatherTypes'

// Server-side only. The Open-Meteo request itself lives in lib/openMeteo.ts (shared with the risk model).

const PAST_HOURS = 24
const FORECAST_HOURS = 144

export async function fetchStationWeather(stationId: string, lat: number, lon: number): Promise<WeatherPayload> {
  const j = await getStationForecast(lat, lon)
  const h = j?.hourly
  if (!h?.time?.length) throw new Error('Open-Meteo returned no hourly data')

  const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null)
  const hours: WxHour[] = h.time.map((t: string, i: number) => {
    const vis = num(h.visibility?.[i])
    return {
      t,
      temp: num(h.temperature_2m?.[i]),
      rh:   num(h.relative_humidity_2m?.[i]),
      vis:  vis == null ? null : vis / 1000,
      rain: num(h.precipitation?.[i]),
      wind: num(h.wind_speed_10m?.[i]),
      dir:  num(h.wind_direction_10m?.[i]),
    }
  })

  // "Now" = last hourly slot whose local time is <= current local time.
  const offsetMs = (typeof j.utc_offset_seconds === 'number' ? j.utc_offset_seconds : 8 * 3600) * 1000
  const nowTime = new Date(Date.now() + offsetMs).toISOString().slice(0, 13) + ':00'
  let nowIdx = 0
  for (let i = 0; i < hours.length; i++) if (hours[i].t <= nowTime) nowIdx = i

  const past = hours.slice(Math.max(0, nowIdx - (PAST_HOURS - 1)), nowIdx + 1)
  const forecast = hours.slice(nowIdx + 1, nowIdx + 1 + FORECAST_HOURS)

  // 5 rolling 24 h windows starting right after "now"
  const days: WxDay[] = []
  for (let k = 0; k < 5; k++) {
    const win = forecast.slice(k * 24, (k + 1) * 24)
    if (!win.length) break
    const vals = win.map(x => x.rain).filter((x): x is number => x != null)
    // Require at least half the hours; otherwise report "no data" rather than a false LOW.
    const enough = vals.length >= 12
    const rain24 = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 10) / 10 : null
    days.push({
      label: k === 0 ? 'Today' : win[0].t.slice(5, 10),
      lead: `+${(k + 1) * 24}h`,
      rain24,
      risk: enough && rain24 != null ? classifyRain24h(rain24) : null,
    })
  }

  return {
    stationId, lat, lon,
    fetchedAt: j.__fetchedAt ?? new Date().toISOString(),   // when the data was downloaded (older if Open-Meteo is down)
    nowTime,
    current: hours[nowIdx] ?? null,
    past, forecast, days,
    soil: h.time.slice(0, nowIdx + 73).map((t: string, i: number) => ({ t, v: num(h.soil_moisture_0_to_7cm?.[i]) })),
    weatherRisk: days[0]?.risk ?? null,
    missingHours: forecast.filter(x => x.temp == null || x.rain == null).length,
  }
}
