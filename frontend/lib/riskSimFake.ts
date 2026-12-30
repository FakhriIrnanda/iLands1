// Pure helpers (no client/server-only code) that build a pretend weather risk for a forced level.
// Used by lib/stationRiskServer.ts: when the /simulate page has a scenario set for a station, the weather risk shows it.
import type { RainReason, StationRisk, StationRiskLevel } from './stationRisk'

export const SCENARIO_LEVEL: Record<'normal' | 'medium' | 'landslide', StationRiskLevel> = { normal: 'LOW', medium: 'MEDIUM', landslide: 'HIGH' }

const FAKE: Record<StationRiskLevel, { rain: number; reason: Pick<RainReason, 'chance' | 'fell' | 'ground' | 'forecast' | 'r24h' | 'r7d' | 'r30d' | 'faded'> }> = {
  LOW:    { rain: 4,   reason: { chance: 0, fell: false, ground: 0, forecast: 3,  r24h: 4,   r7d: 25,  r30d: 150, faded: 15 } },
  MEDIUM: { rain: 20,  reason: { chance: 1, fell: false, ground: 1, forecast: 14, r24h: 15,  r7d: 110, r30d: 300, faded: 50 } },
  HIGH:   { rain: 110, reason: { chance: 2, fell: true,  ground: 2, forecast: 45, r24h: 110, r7d: 300, r30d: 500, faded: 180 } },
}

export function fakeRisk(level: StationRiskLevel, real: StationRisk | null | undefined): StationRisk {
  const f = FAKE[level]
  const local = Date.now() + 8 * 3600e3, step = 2 * 3600e3                 // Malaysian time, whole 2-hour steps
  const at = (k: number) => new Date(Math.floor(local / step) * step - k * step).toISOString().slice(0, 16)
  const dates = real?.next?.length
    ? real.next.map(d => d.date)
    : Array.from({ length: 5 }, (_, i) => new Date(local + i * 86400e3).toISOString().slice(0, 10))
  return {
    level, rainDay: f.rain, basis: 'risk model',
    next: dates.map((date, i) => ({ date, level: i === 0 ? level : null, rainDay: f.rain })),
    rain: {
      ...f.reason, simulated: true, at: at(0), steps: Array.from({ length: 13 }, (_, i) => ({ t: at(12 - i), level })),
      holding: false, eased: false, r6h: Math.round(f.reason.r24h / 3), extreme: 25, wet: [45, 60], slope: real?.rain?.slope ?? 30, capped: false,
    },
  }
}
