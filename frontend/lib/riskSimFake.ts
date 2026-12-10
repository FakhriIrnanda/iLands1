// Pure helpers (no client/server-only code) that build a pretend weather risk for a forced level.
// Used by lib/stationRiskServer.ts: when the /simulate page has a scenario set for a station, the weather risk shows it.
import type { StationRisk, StationRiskLevel } from './stationRisk'

export const SCENARIO_LEVEL: Record<'normal' | 'medium' | 'landslide', StationRiskLevel> = { normal: 'LOW', medium: 'MEDIUM', landslide: 'HIGH' }

const FAKE: Record<StationRiskLevel, { score: number; rain: number; features: StationRisk['features'] }> = {
  LOW:    { score: 0.1, rain: 4,   features: { r1d: 4,   r3d: 10,  r7d: 25,  soil_7d: 0.28, temp: 24, rh: 70 } },
  MEDIUM: { score: 0.5, rain: 45,  features: { r1d: 45,  r3d: 90,  r7d: 140, soil_7d: 0.38, temp: 22, rh: 85 } },
  HIGH:   { score: 0.9, rain: 110, features: { r1d: 110, r3d: 200, r7d: 300, soil_7d: 0.46, temp: 21, rh: 95 } },
}

export function fakeRisk(level: StationRiskLevel, real: StationRisk | null | undefined): StationRisk {
  const f = FAKE[level]
  const dates = real?.next?.length
    ? real.next.map(d => d.date)
    : Array.from({ length: 5 }, (_, i) => new Date(Date.now() + 8 * 3600e3 + i * 86400e3).toISOString().slice(0, 10))
  return { level, score: f.score, rainDay: f.rain, basis: 'risk model', features: f.features, next: dates.map(date => ({ date, level, rainDay: f.rain })) }
}
