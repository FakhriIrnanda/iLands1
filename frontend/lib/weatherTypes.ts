import type { WxRisk } from './weatherRisk'

export interface WxHour {
  t: string            // local time "YYYY-MM-DDTHH:00" (Asia/Kuala_Lumpur)
  temp: number | null  // °C
  rh: number | null    // %
  vis: number | null   // km
  rain: number | null  // mm / h
  wind: number | null  // m/s
  dir: number | null   // degrees, direction the wind comes FROM
}

// ─── Map-layer grid ──────────────────────────────────────────────────────────
export type VarKey = 'rain' | 'temp' | 'wind' | 'rh' | 'vis'

export interface WeatherGrid {
  fetchedAt: string
  nowTime: string                 // local time of hour index NOW_IDX
  lats: number[]                  // ascending
  lons: number[]                  // ascending
  // series[var][pointIndex][hourIndex]; pointIndex = latIdx * lons.length + lonIdx
  // hourIndex 0..167: 23 = now, 0..22 past, 24..167 forecast (+1h..+144h)
  series: Record<VarKey | 'dir' | 'cloud', (number | null)[][]>   // dir = degrees wind comes FROM; cloud = %
}
export const GRID_NOW_IDX = 23
export const GRID_HOURS = 168

export interface WxDay {
  label: string        // "Today" or "MM-DD"
  lead: string         // "+24h"
  rain24: number | null
  risk: WxRisk | null  // null = not enough data to classify
}

export interface WeatherPayload {
  stationId: string
  lat: number
  lon: number
  fetchedAt: string    // ISO
  nowTime: string      // local hour treated as "now"
  current: WxHour | null
  past: WxHour[]       // up to 24 h ending at now
  forecast: WxHour[]   // 144 h after now
  soil: { t: string; v: number | null }[]   // soil moisture 0-7 cm (m3/m3, model estimate), past days up to now + 72 h
  days: WxDay[]        // 5 rolling 24 h windows
  weatherRisk: WxRisk | null
  missingHours: number // forecast hours with missing temp or rain
}
