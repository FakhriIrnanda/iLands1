// Weather risk per station (today + next days). Shared by the /api/weather-risk route and the dashboard.
// This is the risk the dashboard shows for each station (LOW / MEDIUM / HIGH).
export type StationRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH'

import type { RfFeatures } from './weatherRf'

export interface StationRiskDay {
  date: string
  level: StationRiskLevel | null
  rainDay: number | null            // mm
}

export interface StationRisk {
  level: StationRiskLevel
  score: number | null              // risk model score (null when the rain rule was used)
  rainDay: number | null            // rain today, mm
  basis: 'risk model' | 'rain rule' // which method produced the level (rain rule = fallback)
  next: StationRiskDay[]            // today and the next 4 days
  features: RfFeatures | null       // today's model inputs (null when the rain rule was used)
}
