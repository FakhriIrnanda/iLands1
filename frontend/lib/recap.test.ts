import { describe, expect, it } from 'vitest'
import { recapOf } from './recap'

const NOW = new Date('2026-12-30T04:17:00Z')                         // 12:17 in Malaysia
const hour = (h: number) => `2026-12-30T${String(h).padStart(2, '0')}:00`
const model = [6, 7, 8, 9, 10, 11, 12].map(h => ({ t: hour(h), rain: 1 }))
const steps = [
  { t: hour(6), level: 'HIGH' as const }, { t: hour(8), level: 'LOW' as const },
  { t: hour(10), level: 'MEDIUM' as const }, { t: hour(12), level: 'LOW' as const },
]

const full = { [hour(7)]: 1, [hour(8)]: 1.5, [hour(9)]: 0.5, [hour(10)]: 0, [hour(11)]: 2.5, [hour(12)]: 4 }

describe('the last 6 hours', () => {
  it('takes the six whole hours before the report, from the gauge', () => {
    const r = recapOf(NOW, { model, gauge: full, steps })
    expect(r).toMatchObject({ from: hour(6), to: hour(12), rainMm: 9.5, source: 'JPS gauge' })
    expect(r.hours).toEqual([7, 8, 9, 10, 11, 12].map(h => ({ t: hour(h), rainMm: full[hour(h)] })))
  })

  it('says how far the gauge had been read when the last hour is not finished', () => {
    const gauge = full
    expect(recapOf(NOW, { model, gauge, gaugeAt: '2026-12-30T11:45', steps }).readTo).toBe('2026-12-30T11:45')
    expect(recapOf(NOW, { model, gauge, gaugeAt: '2026-12-30T12:15', steps }).readTo).toBeUndefined()
    expect(recapOf(NOW, { model, gauge: null, gaugeAt: '2026-12-30T11:45', steps }).readTo).toBeUndefined()
  })

  it('uses model rain for the whole window when the gauge lacks an hour', () => {
    const r = recapOf(NOW, { model, gauge: { [hour(11)]: 2.5 }, steps })
    expect(r).toMatchObject({ rainMm: 6, source: 'ECMWF' })
  })

  it('leaves the total unknown, not 0, when an hour is missing', () => {
    const r = recapOf(NOW, { model: model.slice(0, 3), gauge: null, steps })
    expect(r.rainMm).toBeNull()
    expect(r.hours.map(h => h.rainMm)).toEqual([1, 1, null, null, null, null])
  })

  it('gives the level at the start of the window and the highest since', () => {
    expect(recapOf(NOW, { model, gauge: null, steps })).toMatchObject({ levelBefore: 'HIGH', levelPeak: 'HIGH' })
    expect(recapOf(NOW, { model, gauge: null, steps: steps.slice(1) })).toMatchObject({ levelBefore: null, levelPeak: 'MEDIUM' })
    expect(recapOf(NOW, { model, gauge: null, steps: null })).toMatchObject({ levelBefore: null, levelPeak: null })
  })
})
