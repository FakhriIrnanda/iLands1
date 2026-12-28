import { describe, it, expect } from 'vitest'
import { dayRain, jpsCategory } from './rainOutlook'

const day = (date: string, rain: (number | null)[]) => rain.map((r, h) => ({ t: `${date}T${String(h).padStart(2, '0')}:00`, rain: r }))
const dry = Array(24).fill(0)
const at = (values: Record<number, number | null>) => dry.map((v, h) => (h in values ? values[h] : v))

describe('dayRain', () => {
  it('gives the heaviest hour, its time, and the wettest 3 hours in a row', () => {
    const d = dayRain(day('2026-12-24', at({ 2: 4, 14: 10, 15: 12.5, 16: 3 })), '2026-12-24')
    expect(d.max1h).toEqual({ mm: 12.5, t: '2026-12-24T15:00' })
    expect(d.max3h).toEqual({ mm: 25.5, t: '2026-12-24T14:00' })
  })
  it('does not add hours from two different days', () => {
    const hours = [...day('2026-12-24', at({ 23: 20 })), ...day('2026-12-25', at({ 0: 20 }))]
    expect(dayRain(hours, '2026-12-24').max3h?.mm).toBe(20)
    expect(dayRain(hours, '2026-12-25').max3h?.mm).toBe(20)
  })
  it('is unavailable, not zero, when any hour of the day is missing', () => {
    expect(dayRain(day('2026-12-24', at({ 5: null })), '2026-12-24')).toEqual({ max1h: null, max3h: null })
    expect(dayRain(day('2026-12-24', dry.slice(0, 20)), '2026-12-24')).toEqual({ max1h: null, max3h: null })
  })
  it('a dry day is zero', () => {
    const d = dayRain(day('2026-12-24', dry), '2026-12-24')
    expect([d.max1h?.mm, d.max3h?.mm]).toEqual([0, 0])
  })
})

describe('jpsCategory', () => {
  it('follows the JPS one-hour classes', () => {
    expect([0, 0.9, 1, 10, 10.1, 30, 30.1, 60, 60.1].map(jpsCategory))
      .toEqual([null, null, 'Light', 'Light', 'Moderate', 'Moderate', 'Heavy', 'Heavy', 'Very heavy'])
  })
})
