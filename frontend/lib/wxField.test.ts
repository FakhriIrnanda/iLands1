import { describe, it, expect } from 'vitest'
import { hourLabel } from './wxField'
import { GRID_NOW_IDX } from './weatherTypes'

const at = (myt: string) => Date.parse(`${myt}:00+08:00`)

describe('hourLabel', () => {
  it('says Now only for the hour the clock is in', () => {
    expect(hourLabel('2026-12-24T18:00', GRID_NOW_IDX, at('2026-12-24T18:40')).sub).toBe('Now')
  })
  it('counts from the clock, so an older grid is not called Now', () => {
    expect(hourLabel('2026-12-24T18:00', GRID_NOW_IDX, at('2026-12-24T20:59')).sub).toBe('2 h ago')
    expect(hourLabel('2026-12-24T18:00', GRID_NOW_IDX + 6, at('2026-12-24T20:59')).sub).toBe('+4 h forecast')
  })
})
