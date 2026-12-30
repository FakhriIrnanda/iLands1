import { describe, it, expect } from 'vitest'
import { sourceLine, briefingDrift, gnssBars, networkRows, weatherNow, summaryCard } from './aiSummaryView'
import type { StationRisk, StationRiskLevel } from './stationRisk'

const risk = (level: StationRiskLevel, mm = 0): StationRisk => ({
  level, rainDay: null, basis: 'risk model',
  next: Array.from({ length: 5 }, (_, i) => ({ date: `d${i}`, level: null, rainDay: mm })),
})

describe('networkRows', () => {
  it('sorts by level, then most rain forecast, then name, with no level last', () => {
    const defs = ['none', 'low', 'medB', 'medA', 'high'].map(id => ({ id, name: id, region: 'Pahang' as const }))
    const rows = networkRows(defs, { low: risk('LOW'), medB: risk('MEDIUM', 5), medA: risk('MEDIUM'), high: risk('HIGH') })
    expect(rows.map(r => r.id)).toEqual(['high', 'medB', 'medA', 'low', 'none'])
    expect(rows[1].rainAhead).toBe(20)                       // the 4 days after today
    expect(rows[4]).toMatchObject({ level: null, rainAhead: null })
  })
})
describe('gnssBars', () => {
  it('keeps the last 30 and keeps missing values missing', () => {
    const rows = Array.from({ length: 31 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, h_vel: i === 30 ? null : 1 }))
    const bars = gnssBars(rows)
    expect(bars).toHaveLength(30)
    expect(bars[29]).toEqual({ date: '2026-11-31', label: '11-31', v: null })
  })
})
describe('summaryCard', () => {
  it('shows the text with its Malaysia build time', () => {
    expect(summaryCard({ id: 'x', builtAt: '2026-12-20T00:30:00.000Z', text: 't', note: '' }))
      .toEqual({ text: 't', builtLabel: 'Built 20 Dec 2026, 08:30 MYT', notice: null })
  })
  it('shows the reason when there is no text', () => {
    expect(summaryCard({ id: null, builtAt: null, text: null, note: 'No reports yet.' }))
      .toEqual({ text: null, builtLabel: null, notice: 'No reports yet.' })
  })
})

const defs = ['A', 'B', 'C'].map(id => ({ id, name: `Site ${id}`, region: 'Selangor' as const }))

describe('weatherNow', () => {
  it('lists the High sites and counts Medium and missing ones', () => {
    const w = weatherNow(defs, { A: risk('HIGH'), B: risk('MEDIUM') })!
    expect(w.high.map(r => r.name)).toEqual(['Site A'])
    expect([w.medium, w.missing]).toEqual([1, 1])
  })
  it('says nothing before any level has arrived, so no answer is never read as no High', () => {
    expect(weatherNow(defs, {})).toBeNull()
  })
})

describe('briefingDrift', () => {
  const saved = { headline: '1 of 3 sites at High weather risk, 1 at Medium', watch: [{ name: 'Site A', level: 'HIGH' as const, rain24Next: 1 }], changes: null }
  it('is silent while the saved briefing still matches', () => {
    expect(briefingDrift(saved, defs, { A: risk('HIGH'), B: risk('MEDIUM'), C: risk('LOW') })).toBeNull()
  })
  it('gives the current counts when they differ', () => {
    expect(briefingDrift(saved, defs, { A: risk('HIGH'), B: risk('HIGH'), C: risk('LOW') })).toBe('2 of 3 sites at High weather risk')
  })
  it('also differs when the counts match but a watched site changed level', () => {
    expect(briefingDrift(saved, defs, { A: risk('MEDIUM'), B: risk('HIGH'), C: risk('LOW') })).toBe('1 of 3 sites at High weather risk, 1 at Medium')
  })
  it('cannot tell without live levels', () => {
    expect(briefingDrift(saved, defs, {})).toBeNull()
  })
})

describe('sourceLine', () => {
  it('names the source and the Malaysia time the levels were checked', () => {
    expect(sourceLine('2026-12-24T13:07:00Z')).toBe('ECMWF weather model data (via Open-Meteo); the level now uses JPS gauge rain where one is usable. Checked 21:07 MYT.')
  })
  it('does not invent a time before there is an answer', () => {
    expect(sourceLine(null)).toBe('ECMWF weather model data (via Open-Meteo); the level now uses JPS gauge rain where one is usable.')
  })
})
