import { describe, it, expect } from 'vitest'
import { addReasons } from './changeReason'
import type { DailyReport } from './dailyReport'

const report = (reason: string | null) => ({ sites: [{ name: 'Tanah Rata', weather: { level: 'HIGH', reason } }] }) as unknown as DailyReport
const briefing = { headline: '', watch: [], changes: [{ name: 'Tanah Rata', from: 'LOW' as const, to: 'HIGH' as const }] }

describe('addReasons', () => {
  it('adds the reason saved with the level', () => {
    expect(addReasons(briefing, report('21 mm fell in the last 24 h.')).changes![0].why).toBe('21 mm fell in the last 24 h.')
  })
  it('keeps the change without a reason when none was saved', () => {
    expect(addReasons(briefing, report(null)).changes).toEqual(briefing.changes)
  })
  it('leaves a briefing without changes alone', () => {
    expect(addReasons({ ...briefing, changes: null }, report('x')).changes).toBeNull()
  })
})
