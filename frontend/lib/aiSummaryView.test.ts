import { describe, it, expect } from 'vitest'
import { featureRows, gnssBars, networkRows, regionCaveat, scoreMeter, summaryCard } from './aiSummaryView'
import type { StationRisk, StationRiskLevel } from './stationRisk'

const risk = (level: StationRiskLevel, high = 0): StationRisk => ({
  level, score: null, rainDay: null, basis: 'risk model', features: null,
  next: Array.from({ length: 5 }, (_, i) => ({ date: `d${i}`, level: i < high ? 'HIGH' : 'LOW', rainDay: null })),
})

describe('networkRows', () => {
  it('sorts by level, then days at High, then name, with no level last', () => {
    const defs = ['none', 'low', 'medB', 'medA', 'high'].map(id => ({ id, name: id, region: 'Pahang' as const }))
    const rows = networkRows(defs, { low: risk('LOW'), medB: risk('MEDIUM', 2), medA: risk('MEDIUM'), high: risk('HIGH') })
    expect(rows.map(r => r.id)).toEqual(['high', 'medB', 'medA', 'low', 'none'])
    expect(rows[4].level).toBeNull()
  })
})
describe('regionCaveat', () => {
  it('warns outside Cameron Highlands only', () => {
    expect(regionCaveat('Cameron Highlands')).toBeNull()
    expect(regionCaveat('Pahang')).toMatch(/indicative only/)
    expect(regionCaveat('Selangor')).toMatch(/indicative only/)
  })
})
describe('featureRows', () => {
  it('formats the model inputs, or nothing', () => {
    expect(featureRows(null)).toEqual([])
    const rows = featureRows({ r1d: 1.23, r3d: 4, r7d: 10, soil_7d: 0.4123, temp: 21.06, rh: 90 })
    expect(rows[0]).toEqual({ label: 'Rain, 1 day', value: '1.2 mm' })
    expect(rows[3]).toEqual({ label: 'Soil moisture, 7 days', value: '0.41 m³/m³' })
    expect(rows.map(r => r.value).slice(4)).toEqual(['21.1 °C', '90.0 %'])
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

describe('scoreMeter', () => {
  it('places a score inside its third of the bar', () => {
    expect(scoreMeter(0, 'LOW')!.position).toBe(0)
    expect(scoreMeter(1, 'HIGH')!.position).toBe(100)
    expect(scoreMeter(0.2243, 'MEDIUM')!.position).toBeCloseTo(33.3, 1)
    expect(scoreMeter(0.4132, 'HIGH')!.position).toBeCloseTo(66.7, 1)
  })
  it('says how close the score is to the next line', () => {
    expect(scoreMeter(0.2276, 'MEDIUM')!.note).toBe('0.003 above the Medium line, 0.186 below the High line.')
    expect(scoreMeter(0.1, 'LOW')!.note).toBe('0.124 below the Medium line.')
    expect(scoreMeter(0.5, 'HIGH')!.note).toBe('0.087 above the High line.')
  })
  it('draws nothing without a score, or when the lines no longer match the model', () => {
    expect(scoreMeter(null, 'LOW')).toBeNull()
    expect(scoreMeter(0.3, 'LOW')).toBeNull()
  })
})
