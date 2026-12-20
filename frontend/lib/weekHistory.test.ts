import { describe, it, expect } from 'vitest'
import type { DailyReport, Feed, SiteReport } from './dailyReport'
import type { WxRisk } from './weatherRisk'
import { buildWeekHistory, weekDates } from './weekHistory'

interface S { id: string; level?: WxRisk | null; feed?: Feed; alerts?: number; gap?: number; gnssFeed?: Feed; lastAt?: string | null }
const site = (s: S): SiteReport => ({
  id: s.id, name: `Site ${s.id}`, region: 'Selangor', approxCoords: false,
  weather: {
    feed: s.feed ?? 'OK', latestAt: null, ageMin: null, now: null, rainPast24hMm: null,
    level: s.level === undefined ? 'LOW' : s.level, basis: 'risk model', forecast: [], gapHours: s.gap ?? 0,
  },
  gnss: { feed: s.gnssFeed ?? 'AWAITING', lastAt: s.lastAt ?? null, ageDays: null },
  alerts: Array.from({ length: s.alerts ?? 0 }, (_, i) => `alert ${i}`),
})
const report = (date: string, sites: S[], generatedAt = `${date}T00:00:00.000Z`): DailyReport => ({
  date, generatedAt, sites: sites.map(site), gnssFeedNote: null,
  counts: { total: sites.length, byRegion: {}, weatherOk: 0, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: 0 },
})
const TODAY = '2026-12-18'

describe('weekDates', () => {
  it('lists 7 dates ending today, oldest first', () => {
    expect(weekDates(TODAY)).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
  })
  it('crosses a year end', () => {
    const d = weekDates('2027-01-02')
    expect(d[0]).toBe('2026-12-27')
    expect(d[6]).toBe('2027-01-02')
    expect(d).toHaveLength(7)
  })
})

describe('buildWeekHistory', () => {
  it('leaves a gap for every day without a snapshot', () => {
    const h = buildWeekHistory([report('2026-12-16', [{ id: 'A' }]), report('2026-12-17', [{ id: 'A' }]), report('2026-12-18', [{ id: 'A' }])], TODAY)
    expect(h.dates).toHaveLength(7)
    expect(h.reportedDates).toEqual(['2026-12-16', '2026-12-17', '2026-12-18'])
    expect(h.sites[0].days.map(c => c === null)).toEqual([true, true, true, true, false, false, false])
  })
  it('uses the newest snapshot of a date, whatever the input order', () => {
    const old = report('2026-12-18', [{ id: 'A', level: 'LOW' }], '2026-12-17T23:00:00.000Z')
    const next = report('2026-12-18', [{ id: 'A', level: 'HIGH' }], '2026-12-18T05:00:00.000Z')
    for (const input of [[old, next], [next, old]]) {
      const h = buildWeekHistory(input, TODAY)
      expect(h.sites[0].days[6]!.level).toBe('HIGH')
      expect(h.newestBuiltAt).toBe('2026-12-18T05:00:00.000Z')
    }
  })
  it('ignores a report from outside the week', () => {
    const h = buildWeekHistory([report('2026-12-01', [{ id: 'A' }]), report('2026-12-19', [{ id: 'A' }])], TODAY)
    expect(h.reportedDates).toEqual([])
    expect(h.sites).toEqual([])
  })
  it('keeps a missing level as null and does not count it as the highest', () => {
    const h = buildWeekHistory([report('2026-12-18', [{ id: 'A', level: null }])], TODAY)
    expect(h.sites[0].days[6]!.level).toBeNull()
    expect(h.highest).toBeNull()
  })
  it('reports the highest level reached', () => {
    const lows = buildWeekHistory([report('2026-12-17', [{ id: 'A', level: 'LOW' }])], TODAY)
    expect(lows.highest).toBe('LOW')
    const med = buildWeekHistory([report('2026-12-17', [{ id: 'A', level: 'LOW' }, { id: 'B', level: 'MEDIUM' }])], TODAY)
    expect(med.highest).toBe('MEDIUM')
    const high = buildWeekHistory([report('2026-12-16', [{ id: 'A', level: 'HIGH' }]), report('2026-12-17', [{ id: 'A', level: 'LOW' }])], TODAY)
    expect(high.highest).toBe('HIGH')
  })
  it('sums gap hours only over days whose weather feed is not offline, and counts OK days', () => {
    const h = buildWeekHistory([
      report('2026-12-16', [{ id: 'A', feed: 'OK', gap: 2 }]),
      report('2026-12-17', [{ id: 'A', feed: 'OFFLINE', gap: 9 }]),
      report('2026-12-18', [{ id: 'A', feed: 'STALE', gap: 1 }]),
    ], TODAY)
    expect(h.sites[0].gapHours).toBe(3)
    expect(h.sites[0].feedOkDays).toBe(1)
  })
  it('totals alerts and lists every site tied for the most', () => {
    const h = buildWeekHistory([
      report('2026-12-17', [{ id: 'A', alerts: 2 }, { id: 'B', alerts: 3 }, { id: 'C', alerts: 0 }]),
      report('2026-12-18', [{ id: 'A', alerts: 1 }, { id: 'B', alerts: 0 }, { id: 'C', alerts: 0 }]),
    ], TODAY)
    expect(h.alertsTotal).toBe(6)
    expect(h.busiest).toEqual({ names: ['Site A', 'Site B'], alerts: 3 })
    expect(h.sites.find(s => s.id === 'A')!.alerts).toBe(3)
  })
  it('has no busiest site when there are no alerts', () => {
    const h = buildWeekHistory([report('2026-12-18', [{ id: 'A' }])], TODAY)
    expect(h.alertsTotal).toBe(0)
    expect(h.busiest).toBeNull()
  })
  it('is empty and says so when there are no reports', () => {
    expect(buildWeekHistory([], TODAY)).toEqual({
      dates: weekDates(TODAY), reportedDates: [], sites: [], highest: null, alertsTotal: 0, busiest: null, newestBuiltAt: null,
    })
  })
  it('gives a null cell where an older snapshot lacks the site', () => {
    const h = buildWeekHistory([report('2026-12-17', [{ id: 'A' }]), report('2026-12-18', [{ id: 'A' }, { id: 'B' }])], TODAY)
    const b = h.sites.find(s => s.id === 'B')!
    expect(b.days[5]).toBeNull()
    expect(b.days[6]).not.toBeNull()
  })
  it('takes the GNSS status from the newest snapshot', () => {
    const h = buildWeekHistory([
      report('2026-12-17', [{ id: 'A', gnssFeed: 'AWAITING' }]),
      report('2026-12-18', [{ id: 'A', gnssFeed: 'OK', lastAt: '2026-12-18' }]),
    ], TODAY)
    expect(h.sites[0].gnss).toEqual({ feed: 'OK', lastAt: '2026-12-18', ageDays: null })
  })
})
