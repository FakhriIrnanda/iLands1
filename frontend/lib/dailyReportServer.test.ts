import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { WeatherPayload } from './weatherTypes'
import type { StationRisk } from './stationRisk'
import type { StationDef } from './stations'
import { collectDailyReport, type CollectDeps } from './dailyReportServer'

const NOW = new Date('2026-12-18T03:00:00Z')

const hours = (n: number) => Array.from({ length: n }, (_, i) => ({ t: `h${i}`, temp: 26, rh: 85, vis: 10, rain: 0.5, wind: 2, dir: 90 }))
const fakeWeather = (def: StationDef): WeatherPayload => ({
  stationId: def.id, lat: def.lat, lon: def.lon, fetchedAt: new Date(NOW.getTime() - 10 * 60000).toISOString(), nowTime: '2026-12-18T11:00',
  current: hours(1)[0], past: hours(24), forecast: hours(144), soil: [],
  days: [0, 1, 2, 3, 4].map(k => ({ label: `d${k}`, lead: `+${(k + 1) * 24}h`, rain24: 5, risk: 'LOW' as const })),
  weatherRisk: 'LOW', missingHours: 0,
})
const fakeRisk: StationRisk = { level: 'LOW', rainDay: 1, basis: 'risk model', next: [] }

const deps = (over: Partial<CollectDeps> = {}): CollectDeps => ({
  weather: async def => fakeWeather(def),
  risk: async () => fakeRisk,
  gnssLast: async () => ({ at: null, anomaly: false }),
  gauges: async () => ({}),
  ...over,
})

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })

describe('collectDailyReport', () => {
  it('puts a recap of the last 6 hours on every site, from the gauge where the level used it', async () => {
    const gauged: StationRisk = { ...fakeRisk, rain: { gauge: { id: 'x', at: '2026-12-18T11:00', lastHour: 1 }, steps: [], at: '2026-12-18T10:00', chance: 0, fell: false, ground: 0, holding: false, eased: false, capped: false, r6h: 0, r24h: 0, r7d: 0, r30d: 0, faded: 0, forecast: 0, extreme: 25, wet: [40, 60], slope: 30 } }
    const r = await collectDailyReport(NOW, deps({
      risk: async () => gauged,
      gauges: async () => ({ SLEM: { '2026-12-18T06:00': 0, '2026-12-18T07:00': 0, '2026-12-18T08:00': 0, '2026-12-18T09:00': 1, '2026-12-18T10:00': 2, '2026-12-18T11:00': 3 } }),
    }))
    expect(r.sites.find(s => s.id === 'SLEM')!.recent).toMatchObject({ rainMm: 6, source: 'JPS gauge' })
    expect(r.sites.find(s => s.id === 'ROMP')!.recent).toMatchObject({ source: 'ECMWF' })
  })

  it('reports all 14 sites: 5 Cameron Highlands, 6 Selangor and 3 Pahang', async () => {
    const r = await collectDailyReport(NOW, deps())
    expect(r.counts.total).toBe(14)
    expect(r.counts.byRegion).toEqual({ 'Cameron Highlands': 5, Selangor: 6, Pahang: 3 })
    expect(r.counts.weatherOk).toBe(14)
  })

  it('keeps the other thirteen sites when one weather fetch fails', async () => {
    const r = await collectDailyReport(NOW, deps({
      weather: async def => { if (def.id === 'FT29') throw new Error('timeout'); return fakeWeather(def) },
    }))
    expect(r.counts.total).toBe(14)
    expect(r.sites.find(s => s.id === 'FT29')!.weather.feed).toBe('OFFLINE')
    expect(r.sites.filter(s => s.id !== 'FT29').every(s => s.weather.feed === 'OK')).toBe(true)
  })

  it('has no level, not LOW, when the risk call fails', async () => {
    const r = await collectDailyReport(NOW, deps({ risk: async () => { throw new Error('model down') } }))
    expect(r.sites.every(s => s.weather.level === null)).toBe(true)
  })

  it('treats a failed or empty GNSS lookup as awaiting', async () => {
    const r = await collectDailyReport(NOW, deps({
      gnssLast: async def => { if (def.id === 'RNGT') throw new Error('read failed'); return { at: null, anomaly: false } },
    }))
    expect(r.sites.every(s => s.gnss.feed === 'AWAITING')).toBe(true)
  })

  it('passes a recent GNSS reading and its anomaly flag through', async () => {
    const r = await collectDailyReport(NOW, deps({
      gnssLast: async def => def.id === 'TNRT' ? { at: '2026-12-17', anomaly: true } : { at: null, anomaly: false },
    }))
    const cusv = r.sites.find(s => s.id === 'TNRT')!
    expect(cusv.gnss.feed).toBe('OK')
    expect(cusv.alerts.join(' ')).toMatch(/GNSS anomaly/)
  })
})
