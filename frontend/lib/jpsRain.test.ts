import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchGauges, mergeGauge, toGauge, withGauge, type Gauge } from './jpsRain'
import { withGaugeLevels } from './rainLevel'
import { modelName } from './rainReason'

const HOUR = 3600_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 16)
const at = (s: string) => Date.parse(`${s}Z`)
const NOW = '2026-12-30T10:20'

/** A gauge with `mm` in every hour of the 31 days up to `last`. */
function gauge(mm: number, last = '2026-12-30T10:00', skip = 0): Gauge {
  const hours: Record<string, number> = {}
  for (let k = skip; k < 744; k++) hours[iso(at('2026-12-30T10:00') - k * HOUR)] = mm
  return { hours, last, lastHour: mm }
}
/** Model rain: `mm` in every hour, from 31 days back to one day ahead. */
function ecmwf(mm: number) {
  const time = Array.from({ length: 768 }, (_, i) => iso(at('2026-12-31T10:00') - (767 - i) * HOUR))
  return { time, precipitation: time.map(() => mm) }
}
const value = (p: { time: string[]; precipitation: (number | null)[] }, t: string) => p.precipitation[p.time.indexOf(t)]

describe('gauge readings', () => {
  it('adds the 5-minute rain into the hour that ends it', () => {
    const g = toGauge([
      { dt: '30/12/2026 08:00', raw: 1 }, { dt: '30/12/2026 08:05', raw: 2 }, { dt: '30/12/2026 09:00', raw: 3 },
      { dt: '30/12/2026 09:05', raw: 0.5 },
    ])!
    expect(g.hours).toEqual({ '2026-12-30T08:00': 1, '2026-12-30T09:00': 5, '2026-12-30T10:00': 0.5 })
    expect(g.last).toBe('2026-12-30T09:05')
    expect(g.lastHour).toBe(3.5)                    // 08:05 to 09:05
  })

  it('ignores error codes and says nothing when there is no reading', () => {
    expect(toGauge([{ dt: '30/12/2026 09:00', raw: -9999 }])).toBeNull()
    expect(toGauge([])).toBeNull()
  })

  it('keeps the whole first hour of the history when newer readings are added', () => {
    const old: Gauge = { hours: { '2026-12-29T00:00': 8, '2026-12-29T01:00': 1 }, last: '2026-12-29T01:00', lastHour: 1 }
    const fresh: Gauge = { hours: { '2026-12-29T00:00': 0.5, '2026-12-29T01:00': 2 }, last: '2026-12-29T01:00', lastHour: 2 }
    expect(mergeGauge(old, fresh, '2026-12-29T00:00').hours).toEqual({ '2026-12-29T00:00': 8, '2026-12-29T01:00': 2 })
  })
})

describe('rain that fell, from the gauge', () => {
  it('replaces the model rain up to the last reading and leaves the forecast alone', () => {
    const p = withGauge(ecmwf(1), gauge(2), NOW)!
    expect(value(p, '2026-12-30T10:00')).toBe(2)
    expect(value(p, '2026-12-30T11:00')).toBe(1)
  })

  it('fills a few missing hours with the model rain', () => {
    const p = withGauge(ecmwf(1), gauge(2, '2026-12-30T10:00', 5), NOW)!
    expect(value(p, '2026-12-30T10:00')).toBe(1)
    expect(value(p, '2026-12-30T05:00')).toBe(2)
  })

  it('is not used when there is no gauge, it is silent, or too much is missing', () => {
    expect(withGauge(ecmwf(1), null, NOW)).toBeNull()
    expect(withGauge(ecmwf(1), gauge(2, '2026-12-30T07:00'), NOW)).toBeNull()
    expect(withGauge(ecmwf(1), gauge(2, '2026-12-30T10:00', 200), NOW)).toBeNull()
  })

  it('is not used when it shows no rain for a week in which the model has plenty', () => {
    expect(withGauge(ecmwf(1), gauge(0), NOW)).toBeNull()
    expect(withGauge(ecmwf(0.1), gauge(0), NOW)).not.toBeNull()       // a dry week is believable
  })
})

describe('levels with gauge rain', () => {
  const site = (level: 'LOW' | 'HIGH', tomorrow: 'LOW' | 'HIGH') => ({
    ok: true as const, level, holding: false, chance: 0 as const, fell: false, eased: false, r6h: 0, ground: 0 as const, forecast: 0, extreme: 25,
    r24h: 0, r7d: 0, r30d: 0, faded: 0, wet: [40, 60] as [number, number], slope: 30, capped: false, steps: [],
    outlook: [{ date: '2026-12-31', level: tomorrow }],
  })
  const reading = { id: '27474', at: '2026-12-30T10:00', lastHour: 3 }

  it('takes the level now from the gauge run and the days ahead from the model run', () => {
    const r = withGaugeLevels(
      { at: '2026-12-30T09:00', sites: { SLEM: site('LOW', 'LOW'), ROMP: site('LOW', 'LOW') } },
      { at: '2026-12-30T09:00', sites: { SLEM: site('HIGH', 'HIGH'), ROMP: site('HIGH', 'HIGH') } },
      { SLEM: reading },
    )
    expect(r.sites.SLEM).toMatchObject({ level: 'HIGH', outlook: [{ level: 'LOW' }], gauge: reading })
    expect(r.sites.ROMP).toMatchObject({ level: 'LOW' })              // no usable gauge
    expect(r.sites.ROMP).not.toHaveProperty('gauge')
  })

  it('says on screen which rain the level used', () => {
    const rain = { ...site('LOW', 'LOW'), at: '2026-12-30T09:00' }
    expect(modelName({ rain: { ...rain, gauge: reading } })).toContain('JPS gauge, last reading 10:00')
    expect(modelName({ rain })).toContain('no usable JPS gauge')
  })
})

describe('when JPS does not answer', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('does not ask again for a few minutes, so pages and reports are not held up', async () => {
    const down = vi.fn().mockRejectedValue(new Error('timeout'))
    vi.stubGlobal('fetch', down)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('MYLANDSLIDE_CACHE_DIR', '/nonexistent/jps-test')
    expect(await fetchGauges(['down-1'], NOW)).toEqual({ 'down-1': null })
    expect(await fetchGauges(['down-1'], NOW)).toEqual({ 'down-1': null })
    expect(down).toHaveBeenCalledTimes(1)
  })
})
