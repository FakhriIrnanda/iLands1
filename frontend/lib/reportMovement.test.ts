import { describe, it, expect } from 'vitest'
import type { GNSSRow } from './parseCSV'
import { summariseMovement } from './reportMovement'

const row = (date: string, h: number | null, anomaly = 'NO'): GNSSRow => ({ date, h_vel_mmday: h, anomaly_any: anomaly } as GNSSRow)
const days = (n: number, h: (i: number) => number | null, anomalyAt: number[] = []) =>
  Array.from({ length: n }, (_, i) => row(`2026-04-${String(i + 1).padStart(2, '0')}`, h(i), anomalyAt.includes(i) ? 'YES' : 'NO'))

describe('summariseMovement', () => {
  it('is null for a station with no records, never zeros', () => {
    expect(summariseMovement([])).toBeNull()
  })

  it('averages the last 7 records, the 7 before, and counts anomaly days in the last 7', () => {
    const m = summariseMovement(days(14, i => (i < 7 ? 1 : 2), [8, 13, 3]))!
    expect(m.start).toBe('2026-04-08')
    expect(m.end).toBe('2026-04-14')
    expect(m.avgHVel).toBe(2)
    expect(m.prevAvgHVel).toBe(1)
    expect(m.anomalyDays).toBe(2)
  })

  it('has no previous average with fewer than 8 records', () => {
    expect(summariseMovement(days(5, () => 1))!.prevAvgHVel).toBeNull()
  })

  it('has no average when every recent velocity is missing, never 0', () => {
    expect(summariseMovement(days(7, () => null))!.avgHVel).toBeNull()
  })
})
