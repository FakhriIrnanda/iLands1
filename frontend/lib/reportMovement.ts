import type { GNSSRow } from './parseCSV'
import type { ReportStation } from './reportTypes'

const avg = (rows: GNSSRow[]): number | null => {
  const v = rows.map(r => r.h_vel_mmday).filter((x): x is number => x !== null)
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
}

/** Ground movement figures for the weekly report. null when the station has no records yet; a missing average stays null, never 0. */
export function summariseMovement(rows: GNSSRow[]): ReportStation['movement'] {
  if (!rows.length) return null
  const last7 = rows.slice(-7), prev7 = rows.slice(-14, -7)
  return {
    start: last7[0].date, end: last7[last7.length - 1].date,
    avgHVel: avg(last7), prevAvgHVel: avg(prev7),
    anomalyDays: last7.filter(r => r.anomaly_any === 'YES').length,
  }
}
