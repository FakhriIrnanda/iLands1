import type { StationRiskLevel } from './stationRisk'

/**
 * The level a screen shows for a station.
 * With a live GNSS reading: that level (as before). Without one: the weather level. With neither: null, which the
 * screen must show as "Awaiting data". Missing data is never turned into LOW.
 */
export function displayRisk(
  live: { current: { risk: string } | null } | undefined,
  weather: StationRiskLevel | null,
): { level: StationRiskLevel | null; source: 'gnss' | 'weather' | null } {
  const g = live?.current?.risk
  if (g === 'LOW' || g === 'MEDIUM' || g === 'HIGH') return { level: g, source: 'gnss' }
  if (weather) return { level: weather, source: 'weather' }
  return { level: null, source: null }
}
