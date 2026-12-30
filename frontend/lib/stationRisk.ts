// Weather risk per station (today + next days). Shared by the /api/weather-risk route and the dashboard.
// This is the risk the dashboard shows for each station (LOW / MEDIUM / HIGH).
export type StationRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH'

export interface StationRiskDay {
  date: string
  level: StationRiskLevel | null
  estimate?: boolean                // a day ahead: worked out from forecast rain, much less reliable than the level for now
  rainDay: number | null            // mm
}

/** The JPS gauge whose rain the level used. */
export interface GaugeReading { id: string; at: string; lastHour: number }

/** Why the level is what it is. It is recomputed every 2 hours. All rain in mm. */
export interface RainReason {
  at: string                        // the step the level belongs to, local 'YYYY-MM-DDTHH:00'
  steps: { t: string; level: StationRiskLevel | null }[]   // every 2 h over the last 24 h, the current one last
  holding: boolean                  // the inputs are already lower; the level falls after two lower steps in a row
  chance: 0 | 1 | 2                 // chance of extreme rain in the next 24 h: small, medium, large
  fell: boolean                     // extreme rain fell in the last 24 h (counts as a large chance)
  eased: boolean                    // that rain is over and no more is likely, so it no longer makes the level HIGH
  ground: 0 | 1 | 2                 // rain already fallen: normal, high, very high
  forecast: number; extreme: number   // forecast: regional mean for the next 24 h
  r6h: number; r24h: number; r7d: number; r30d: number
  faded: number                     // mm of the last 30 days, where rain counts half after 3 days
  wet: [number, number]             // high and very high limits for `faded`
  slope: number                     // degrees, steep ground within 300 m (95th percentile)
  gauge?: GaugeReading              // set when what already fell is measured; otherwise all rain is ECMWF
  simulated?: boolean               // made up by the /simulate page
  capped: boolean                   // rain alone says HIGH, but the site is flat, so it stops at MEDIUM
}

export interface StationRisk {
  level: StationRiskLevel
  rainDay: number | null            // rain today, mm
  basis: 'risk model' | 'rain rule' // which method produced the level (rain rule = fallback)
  next: StationRiskDay[]            // today and the next 4 days (days ahead: estimates)
  rain?: RainReason                 // set by the risk model, not by the rain rule
}

/** Rain forecast for the 4 days after today, in mm; null when a day is missing. */
export function rainAhead(risk: StationRisk | null | undefined): number | null {
  const days = (risk?.next ?? []).slice(1, 5).map(d => d.rainDay)
  if (days.length < 4 || days.some(v => v === null)) return null
  return Math.round((days as number[]).reduce((a, b) => a + b, 0) * 10) / 10
}

/** Shown wherever levels for the days ahead appear. */
export const ESTIMATE_NOTE = 'Est. = the highest level expected that day, from forecast rain. In tests about half of the High days one or two days ahead were missed, and later days were not tested. Do not read Low as safe.'
