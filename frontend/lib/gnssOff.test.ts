import { describe, it, expect } from 'vitest'
import { parseStationCSV, getStationMeta } from './parseCSV'
import { STATION_IDS } from './stations'
import { getLatestReading } from './dataAdapter'
import { DEMO_MOVEMENT_ENABLED } from './demoMovement'

// No GNSS is installed at these sites yet, so no station may show a recorded or made-up reading.
describe('GNSS is awaiting live data everywhere', () => {
  it('no station has records', async () => {
    for (const id of STATION_IDS) {
      expect(parseStationCSV(id)).toEqual([])
      expect(getStationMeta(id)).toBeNull()
      expect(await getLatestReading(id)).toBeNull()
    }
  })
  it('made-up movement preview is off by default', () => {
    expect(DEMO_MOVEMENT_ENABLED).toBe(false)
  })
})
