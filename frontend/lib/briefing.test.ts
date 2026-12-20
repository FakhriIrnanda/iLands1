import { describe, it, expect } from 'vitest'
import { buildBriefing, yesterdayOf } from './briefing'
import type { DailyReport, SiteReport } from './dailyReport'
import type { WxRisk } from './weatherRisk'

const site = (name: string, level: WxRisk | null, rain: number | null = 0): SiteReport => ({
  id: name, name, region: 'Pahang', approxCoords: false,
  weather: { feed: 'OK', latestAt: null, ageMin: 0, now: null, rainPast24hMm: 0, level, basis: null, gapHours: 0,
    forecast: [{ lead: '+24h', rainMm: rain, level: null }] },
  gnss: { feed: 'OK', lastAt: null, ageDays: null }, alerts: [],
})
const report = (date: string, sites: SiteReport[]) => ({ date, sites }) as DailyReport

describe('yesterdayOf', () => {
  it('crosses months and years', () => {
    expect(yesterdayOf('2026-12-20')).toBe('2026-12-19')
    expect(yesterdayOf('2027-01-01')).toBe('2026-12-31')
  })
})
describe('buildBriefing', () => {
  const today = report('2026-12-20', [site('a', 'LOW', 90), site('b', 'HIGH', 1), site('c', 'MEDIUM', 5), site('d', 'MEDIUM', 40), site('e', null, 200)])

  it('lists the three sites to watch: level first, then forecast rain', () => {
    expect(buildBriefing(today, null).watch.map(w => w.name)).toEqual(['b', 'd', 'c'])
  })
  it('counts the sites at High in the headline, and those without a level', () => {
    expect(buildBriefing(today, null).headline).toBe('1 of 5 sites at High weather risk, 2 at Medium, 1 without a level')
  })
  it('lists only real level changes', () => {
    const before = report('2026-12-19', [site('a', 'MEDIUM'), site('b', 'HIGH'), site('c', null), site('e', 'LOW')])
    expect(buildBriefing(today, before).changes).toEqual([{ name: 'a', from: 'MEDIUM', to: 'LOW' }])
  })
  it('says nothing was compared without a report from yesterday', () => {
    expect(buildBriefing(today, null).changes).toBeNull()
  })
})
