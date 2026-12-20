import { describe, it, expect } from 'vitest'
import { STATION_LIST } from './stations'
import { STATIONS, STATION_IDS, STATION_MAP } from './sensorConfig'

describe('sensor config', () => {
  it('covers every station in the station list', () => {
    expect(STATION_IDS).toHaveLength(14)
    for (const s of STATION_LIST) expect(STATION_MAP[s.id]).toBeDefined()
  })

  it('sets up a Selangor site for its first live GNSS reading', () => {
    const c = STATION_MAP.FT01
    expect(c.sensors).toEqual({ gnss: true, aws: false, tilt: false, soilMoisture: false, crackmeter: false })
    expect(c.established).toBeNull()
    expect(c.thresholds).toEqual({ medium: 2, high: 5, vertMedium: 10, vertHigh: 25, zScore: 2.5 })
    expect(c.connection?.protocol).toBe('http')
    expect(c.connection?.pollInterval).toBe(300)
  })

  it('sets up a Pahang site the same way as a Selangor one', () => {
    for (const id of ['SLEM', 'PEKN', 'ROMP']) {
      const c = STATION_MAP[id]
      expect(c.sensors).toEqual({ gnss: true, aws: false, tilt: false, soilMoisture: false, crackmeter: false })
      expect(c.established).toBeNull()
    }
  })

  it('takes name and coordinates from the station list', () => {
    expect(STATION_MAP.FT68.name).toBe('FT 68 Jalan Gombak - Bentong')
    expect(STATIONS.find(s => s.id === 'FT29')?.lat).toBe(2.95012879113161)
  })
})
