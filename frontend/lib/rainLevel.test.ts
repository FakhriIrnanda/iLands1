import { describe, expect, it } from 'vitest'
import { dailyRain, toStationRisks } from './rainLevel'
import { modelName, reasonLine, reasonRows } from './rainReason'
import { fakeRisk } from './riskSimFake'

const site = {
  ok: true as const, level: 'HIGH' as const, holding: false, chance: 1 as const, fell: false, eased: false, r6h: 4, ground: 2 as const, forecast: 12, extreme: 20.1,
  r24h: 19, r7d: 134.6, r30d: 333.9, faded: 84, wet: [43, 58] as [number, number], slope: 28.7, capped: false,
  steps: [{ t: '2026-12-28T15:00', level: 'MEDIUM' as const }, { t: '2026-12-28T18:00', level: 'HIGH' as const }],
}
const rain = { BRCH: [{ date: '2026-12-28', rainDay: 20.8 }, { date: '2026-12-29', rainDay: 5 }] }

describe('rain-based level', () => {
  it('gives later days the estimated level, marked as an estimate', () => {
    const r = toStationRisks({ at: '2026-12-28T18:00', sites: { BRCH: { ...site, outlook: [{ date: '2026-12-29', level: 'MEDIUM' as const }] } } }, rain).BRCH
    expect(r).toMatchObject({ level: 'HIGH', basis: 'risk model', rainDay: 20.8 })
    expect(r.next).toEqual([{ date: '2026-12-28', level: 'HIGH', rainDay: 20.8 }, { date: '2026-12-29', level: 'MEDIUM', rainDay: 5, estimate: true }])
    expect(r.rain).not.toHaveProperty('outlook')
    expect(r.rain!.steps).toHaveLength(2)
    expect(modelName(r)).toContain('As of 18:00 MYT')
  })

  it('leaves out a site without a level, so the fallback rule is used', () => {
    expect(toStationRisks({ at: '2026-12-28T18:00', sites: { BRCH: { ok: false } } }, rain)).toEqual({})
  })

  it('explains the level in words', () => {
    const r = { at: '2026-12-28T18:00', ...site }
    expect(reasonRows(r).map(x => x.value)).toEqual(['Medium chance', 'Very high', '29°'])
    expect(reasonLine(r)).toBe('Medium chance of extreme rain in the next 24 h, and rain over the past days is very high (135 mm in 7 days).')
    expect(reasonLine({ ...r, fell: true, r24h: 21, ground: 0, holding: true })).toBe('21 mm fell in the last 24 h, and rain over the past days is not unusual. Easing: the level drops if the next step is lower too.')
  })

  it('says when extreme rain has eased', () => {
    const r = { at: '2026-12-28T18:00', ...site, fell: true, eased: true, r24h: 21, r6h: 1 }
    expect(reasonLine(r)).toMatch(/^21 mm fell in the last 24 h but the rain has eased, and rain over the past days is very high/)
    expect(reasonRows(r)[0].value).toBe('Fell, now easing')
  })

  it('says when a flat site is held at Medium', () => {
    const r = { at: '2026-12-28T18:00', ...site, slope: 9.6, capped: true }
    expect(reasonLine(r)).toContain('Held at Medium because the ground is flat.')
    expect(reasonRows(r)[2]).toMatchObject({ label: 'Slope', value: '10°' })
  })

  it('marks a simulated level as simulated and gives later days no level', () => {
    const r = fakeRisk('HIGH', null)
    expect(modelName(r)).toBe('Simulated scenario, not real weather.')
    expect(r.next.map(d => d.level)).toEqual(['HIGH', null, null, null, null])
    expect(r.rain!.steps).toHaveLength(9)
  })

  it('adds up calendar days and leaves incomplete days empty', () => {
    const time = Array.from({ length: 30 }, (_, i) => `2026-12-${28 + Math.floor(i / 24)}T${String(i % 24).padStart(2, '0')}:00`)
    expect(dailyRain({ time, precipitation: time.map(() => 0.5) }, ['2026-12-28', '2026-12-29'])).toEqual([{ date: '2026-12-28', rainDay: 12 }, { date: '2026-12-29', rainDay: null }])
  })
})
