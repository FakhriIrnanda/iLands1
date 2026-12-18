import { describe, it, expect } from 'vitest'
import { STATION_LIST, STATION_IDS, stationDef } from './stations'

const byRegion = (r: string) => STATION_LIST.filter(s => s.region === r)

describe('station list', () => {
  it('has 11 stations with unique ids', () => {
    expect(STATION_LIST).toHaveLength(11)
    expect(new Set(STATION_IDS).size).toBe(11)
  })

  it('has 5 Cameron Highlands stations, each with slope attributes', () => {
    const cam = byRegion('Cameron Highlands')
    expect(cam.map(s => s.id).sort()).toEqual(['BAKO', 'CUSV', 'MYVA', 'RTTR', 'SAMP'])
    for (const s of cam) expect(s.hazard).toBeDefined()
  })

  it('has 6 Selangor stations without surveyed slope attributes', () => {
    const sel = byRegion('Selangor')
    expect(sel.map(s => s.id).sort()).toEqual(['FT01', 'FT29', 'FT31', 'FT55A', 'FT55B', 'FT68'])
    for (const s of sel) expect(s.hazard).toBeUndefined()
  })

  it('uses the coordinates the user gave', () => {
    const at = (id: string) => [stationDef(id)!.lat, stationDef(id)!.lon]
    expect(at('FT01')).toEqual([3.3188176, 101.5980723])
    expect(at('FT29')).toEqual([2.95012879113161, 101.658810986682])
    expect(at('FT31')).toEqual([2.8989036, 101.7953715])
    expect(at('FT55B')).toEqual([3.5685383, 101.6969066])
    expect(at('FT68')).toEqual([3.3388821, 101.7728524])
  })

  it('flags only the Batang Kali coordinates as approximate', () => {
    expect(STATION_LIST.filter(s => s.approxCoords).map(s => s.id)).toEqual(['FT55A'])
  })

  it('keeps the name the user gave', () => {
    expect(stationDef('FT68')?.name).toBe('FT 68 Jalan Gombak - Bentong')
  })
})
