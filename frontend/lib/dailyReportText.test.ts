import { describe, it, expect } from 'vitest'
import type { DailyReport, SiteReport } from './dailyReport'
import { renderDailyReportMarkdown } from './dailyReportText'

const win = (lead: '+24h' | '+48h' | '+72h', rainMm: number | null, level: 'LOW' | 'MEDIUM' | 'HIGH' | null) => ({ lead, rainMm, level })
const site = (id: string, over: Partial<SiteReport> = {}): SiteReport => ({
  id, name: `Site ${id}`, region: 'Selangor', approxCoords: false,
  weather: {
    feed: 'OK', latestAt: '2026-12-18T02:30:00.000Z', ageMin: 30, now: { tempC: 26.6, rhPct: 86, windMs: 1.2 },
    rainPast24hMm: 5.4, level: 'LOW', basis: 'risk model',
    forecast: [win('+24h', 12.4, 'LOW'), win('+48h', 3, 'LOW'), win('+72h', 1.5, 'LOW')], gapHours: 0,
  },
  gnss: { feed: 'AWAITING', lastAt: null, ageDays: null },
  alerts: [], ...over,
})
const report = (sites: SiteReport[]): DailyReport => ({
  date: '2026-12-18', generatedAt: '2026-12-18T03:00:00.000Z', sites,
  counts: { total: sites.length, byRegion: {}, weatherOk: sites.length, weatherStale: 0, weatherOffline: 0, gnssOk: 0, gnssStale: 0, gnssOffline: 0, gnssAwaiting: sites.length },
  gnssFeedNote: null,
})
const section = (md: string, title: string) => md.split(/^## /m).find(s => s.startsWith(title)) ?? ''
const rows = (sec: string) => sec.split('\n').filter(l => l.startsWith('|')).slice(2)       // minus header and separator

describe('renderDailyReportMarkdown', () => {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']

  it('starts with the dated title', () => {
    expect(renderDailyReportMarkdown(report([site('A')])).startsWith('# MyLandslide daily report - 2026-12-18')).toBe(true)
  })

  it('lists every site in the feed status table with the weather summary line', () => {
    const md = renderDailyReportMarkdown(report(ids.map(id => site(id))))
    expect(rows(section(md, 'Feed status'))).toHaveLength(11)
    expect(md).toContain('Weather: 11 OK, 0 stale, 0 offline of 11 sites')
  })

  it('prints the latest data time in Kuala Lumpur time', () => {
    expect(renderDailyReportMarkdown(report([site('A')]))).toContain('2026-12-18 10:30')
  })

  it('prints unavailable, never 0 mm, for a missing forecast window', () => {
    const s = site('A'); s.weather.forecast = [win('+24h', null, null), win('+48h', 3, 'LOW'), win('+72h', 1.5, 'LOW')]
    const forecast = section(renderDailyReportMarkdown(report([s])), 'Forecast')
    expect(forecast).toContain('unavailable')
    expect(forecast).not.toMatch(/\b0 mm/)
    expect(forecast).toContain('3 mm LOW')
  })

  it('shows an offline weather feed and prints unavailable for its readings', () => {
    const s = site('A'); s.weather = { ...s.weather, feed: 'OFFLINE', latestAt: null, ageMin: null, now: null, rainPast24hMm: null, level: null, basis: null }
    const md = renderDailyReportMarkdown(report([s]))
    expect(section(md, 'Feed status')).toContain('OFFLINE')
    expect(section(md, 'Latest readings')).toContain('unavailable')
  })

  it('does not report 0 gap hours for a site whose weather feed is offline', () => {
    const s = site('A'); s.weather = { ...s.weather, feed: 'OFFLINE', latestAt: null, ageMin: null, now: null, rainPast24hMm: null, level: null, basis: null, gapHours: 0 }
    const row = rows(section(renderDailyReportMarkdown(report([s])), 'Forecast'))[0]
    expect(row.trim().endsWith('| unavailable |')).toBe(true)
  })

  it('says awaiting for a GNSS feed with no reading yet', () => {
    expect(section(renderDailyReportMarkdown(report([site('A')])), 'Feed status')).toContain('Awaiting live data')
  })

  it('marks an approximate location', () => {
    expect(renderDailyReportMarkdown(report([site('A', { approxCoords: true })]))).toContain('Site A (approx. location)')
  })

  it('groups alerts under the site name, or says there are none', () => {
    expect(section(renderDailyReportMarkdown(report([site('A')])), 'Alerts')).toContain('No alerts.')
    const md = renderDailyReportMarkdown(report([site('A', { alerts: ['Weather risk HIGH now (risk model)'] })]))
    expect(section(md, 'Alerts')).toMatch(/\*\*Site A\*\*[\s\S]*Weather risk HIGH now/)
  })

  it('includes the GNSS note when there is one', () => {
    const r = report([site('A')]); r.gnssFeedNote = 'GNSS: 1 awaiting first data of 1 sites'
    expect(renderDailyReportMarkdown(r)).toContain('GNSS: 1 awaiting first data of 1 sites')
  })
})
