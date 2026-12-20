import { describe, it, expect } from 'vitest'
import { dailyFileName, weeklyFileName } from './reportFileName'

describe('report file names', () => {
  it('names a daily report by its date and hour', () => {
    expect(dailyFileName('2026-12-18T08')).toBe('Daily-Report-2026-12-18-08h')
  })
  it('names a weekly report by the date its week ends', () => {
    expect(weeklyFileName('2026-12-18')).toBe('Weekly-Report-2026-12-18')
  })
  it('gives daily and weekly different names for the same date', () => {
    expect(dailyFileName('2026-12-18T08')).not.toBe(weeklyFileName('2026-12-18'))
  })
  it('stays short and safe for a file name', () => {
    for (const n of [dailyFileName('2026-12-18T08'), weeklyFileName('2026-12-18')]) {
      expect(n.length).toBeLessThan(32)
      expect(n).toMatch(/^[A-Za-z0-9-]+$/)
    }
  })
})
