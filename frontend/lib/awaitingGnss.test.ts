import { describe, it, expect } from 'vitest'
import { stationDef } from './stations'
import { awaitingLivePayload, awaitingStationMeta } from './awaitingGnss'

const ft01 = stationDef('FT01')!

describe('awaiting-GNSS payloads', () => {
  it('live payload has no reading and is not online', () => {
    const p = awaitingLivePayload(ft01, 'csv')
    expect(p.awaitingGnss).toBe(true)
    expect(p.online).toBe(false)
    expect(p.current).toBeNull()
    expect(p.station).toBe('FT01')
    expect(p.dataSource).toBe('csv')
  })

  it('live payload never carries a risk level or score', () => {
    const text = JSON.stringify(awaitingLivePayload(ft01, 'live'))
    expect(text).not.toMatch(/LOW|Low|MEDIUM|HIGH|score|risk/)
  })

  it('station meta has no records and no risk', () => {
    const m = awaitingStationMeta(ft01)
    expect(m.riskLevel).toBeNull()
    expect(m.riskScore).toBeNull()
    expect(m.totalRecords).toBe(0)
    expect(m.latestDate).toBeNull()
    expect(m.anomalyToday).toBe(false)
    expect(m.lat).toBe(3.3188176)
  })
})
