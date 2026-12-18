import { describe, it, expect } from 'vitest'
import { displayRisk } from './displayRisk'

describe('displayRisk', () => {
  it('uses the GNSS level when a live reading exists', () => {
    expect(displayRisk({ current: { risk: 'HIGH' } }, 'LOW')).toEqual({ level: 'HIGH', source: 'gnss' })
  })

  it('falls back to the weather level while GNSS is awaiting', () => {
    expect(displayRisk({ current: null }, 'MEDIUM')).toEqual({ level: 'MEDIUM', source: 'weather' })
  })

  it('has no level when neither is known, never LOW', () => {
    expect(displayRisk({ current: null }, null)).toEqual({ level: null, source: null })
  })

  it('has no level before the first poll when the weather level is also unknown', () => {
    expect(displayRisk(undefined, null)).toEqual({ level: null, source: null })
  })

  it('uses the weather level before the first poll when it is known', () => {
    expect(displayRisk(undefined, 'HIGH')).toEqual({ level: 'HIGH', source: 'weather' })
  })
})
