import { describe, it, expect } from 'vitest'
import { STATION_LIST, STATION_IDS, stationDef, currentStationId } from './stations'

const byRegion = (r: string) => STATION_LIST.filter(s => s.region === r)

describe('station list', () => {
  it('has 14 stations with unique ids', () => {
    expect(STATION_LIST).toHaveLength(14)
    expect(new Set(STATION_IDS).size).toBe(14)
  })

  it('has 5 Cameron Highlands stations, each with slope attributes', () => {
    const cam = byRegion('Cameron Highlands')
    expect(cam.map(s => s.id).sort()).toEqual(['BRCH', 'HKNT', 'RLTR', 'RNGT', 'TNRT'])
    for (const s of cam) expect(s.hazard).toBeDefined()
  })

  it('has 6 Selangor stations without surveyed slope attributes', () => {
    const sel = byRegion('Selangor')
    expect(sel.map(s => s.id).sort()).toEqual(['FT01', 'FT29', 'FT31', 'FT55A', 'FT55B', 'FT68'])
    for (const s of sel) expect(s.hazard).toBeUndefined()
  })

  it('has 3 Pahang stations without surveyed slope attributes', () => {
    const pah = byRegion('Pahang')
    expect(pah.map(s => s.id).sort()).toEqual(['PEKN', 'ROMP', 'SLEM'])
    for (const s of pah) expect(s.hazard).toBeUndefined()
  })

  it('names the Pahang stations after their places', () => {
    expect(stationDef('SLEM')).toMatchObject({ name: 'Sungai Lembing', place: 'Sungai Lembing', location: 'Sungai Lembing, Kuantan, Pahang' })
    expect(stationDef('ROMP')).toMatchObject({ name: 'Kuala Rompin', location: 'Kuala Rompin, Pahang' })
    expect(stationDef('PEKN')).toMatchObject({ name: 'Pekan', location: 'Pekan, Pahang' })
  })

  it('puts each Pahang station in the right part of Pahang', () => {
    for (const id of ['SLEM', 'ROMP', 'PEKN']) {
      const s = stationDef(id)!
      expect(s.lat).toBeGreaterThan(2.5); expect(s.lat).toBeLessThan(4.2)
      expect(s.lon).toBeGreaterThan(102.9); expect(s.lon).toBeLessThan(103.7)
    }
    expect(stationDef('SLEM')!.lat).toBeGreaterThan(stationDef('ROMP')!.lat)     // Sungai Lembing is north of Rompin
  })

  it('uses the coordinates the user gave', () => {
    const at = (id: string) => [stationDef(id)!.lat, stationDef(id)!.lon]
    expect(at('FT01')).toEqual([3.3188176, 101.5980723])
    expect(at('FT29')).toEqual([2.95012879113161, 101.658810986682])
    expect(at('FT31')).toEqual([2.8989036, 101.7953715])
    expect(at('FT55B')).toEqual([3.5685383, 101.6969066])
    expect(at('FT68')).toEqual([3.3388821, 101.7728524])
  })

  it('flags the Batang Kali and the three Pahang coordinates as approximate', () => {
    expect(STATION_LIST.filter(s => s.approxCoords).map(s => s.id)).toEqual(['FT55A', 'SLEM', 'ROMP', 'PEKN'])
  })

  it('keeps the name the user gave', () => {
    expect(stationDef('FT68')?.name).toBe('FT 68 Jalan Gombak - Bentong')
  })
})

describe('old station codes in saved reports', () => {
  it('map to the current code, and current codes are unchanged', () => {
    expect(['BAKO', 'CUSV', 'MYVA', 'SAMP', 'RTTR'].map(currentStationId)).toEqual(['RNGT', 'TNRT', 'BRCH', 'HKNT', 'RLTR'])
    expect(currentStationId('FT01')).toBe('FT01')
  })
})
