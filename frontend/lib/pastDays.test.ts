import { describe, it, expect } from 'vitest'
import { pastDays } from './pastDays'

const day = (date: string, v: number, hours = 24) => Array.from({ length: hours }, (_, h) => ({ t: `${date}T${String(h).padStart(2, '0')}:00`, v }))
const week = {
  dates: ['2026-12-22', '2026-12-23', '2026-12-24'],
  sites: [{ id: 'BRCH', days: [{ level: 'HIGH' as const }, null, { level: 'LOW' as const }] }],
}

describe('pastDays', () => {
  const rows = pastDays(week, 'BRCH', [{ date: '2026-12-22', rain: 12.5 }], [...day('2026-12-22', 0.4), ...day('2026-12-23', 0.5, 5)], '2026-12-24')
  it('lists the complete days before today, newest first', () => {
    expect(rows.map(r => r.date)).toEqual(['2026-12-23', '2026-12-22'])
  })
  it('puts the saved level beside the rain and soil moisture of the same day', () => {
    expect(rows[1]).toEqual({ date: '2026-12-22', level: 'HIGH', rain: 12.5, soil: 0.4 })
  })
  it('keeps what is missing empty: no report, no rain figure, a half day of soil', () => {
    expect(rows[0]).toEqual({ date: '2026-12-23', level: null, rain: null, soil: null })
  })
})
