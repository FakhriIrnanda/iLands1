import { describe, it, expect } from 'vitest'
import type { SiteReport } from './dailyReport'
import { chartRows, filterSites, groupByDate, hourlySeries, mytTime, pickDefault, selectionNotice } from './dailyReportView'
import { metaOf } from './snapshotId'

const ids = ['2026-12-18T07', '2026-12-18T13', '2026-12-17T07'].map(metaOf)

describe('groupByDate', () => {
  it('groups by date, newest date first and newest hour first', () => {
    const g = groupByDate(ids)
    expect(g.map(x => x.date)).toEqual(['2026-12-18', '2026-12-17'])
    expect(g[0].snapshots.map(s => s.id)).toEqual(['2026-12-18T13', '2026-12-18T07'])
    expect(g[1].snapshots.map(s => s.id)).toEqual(['2026-12-17T07'])
  })
  it('is empty for no snapshots', () => {
    expect(groupByDate([])).toEqual([])
  })
})

describe('pickDefault', () => {
  it('picks the newest snapshot', () => {
    expect(pickDefault(ids)!.id).toBe('2026-12-18T13')
  })
  it('is null when there are none', () => {
    expect(pickDefault([])).toBeNull()
  })
})

describe('selectionNotice', () => {
  it('says there are no reports yet', () => {
    expect(selectionNotice(null, '2026-12-18')).toBe('No reports yet. The first one is built by the daily job (about 08:30 Malaysia time).')
  })
  it('has no notice when the snapshot is from today', () => {
    expect(selectionNotice(metaOf('2026-12-18T07'), '2026-12-18')).toBeNull()
  })
  it('warns when the newest snapshot is from an earlier day', () => {
    expect(selectionNotice(metaOf('2026-12-17T07'), '2026-12-18')).toBe('No report has been built yet today. Showing the latest, from 17 Dec 2026.')
  })
  it('does not warn when the snapshot is dated after the local day (clock skew)', () => {
    expect(selectionNotice(metaOf('2026-12-19T07'), '2026-12-18')).toBeNull()
  })
})

describe('mytTime', () => {
  it('shows Malaysia time as HH:mm', () => {
    expect(mytTime('2026-12-18T02:30:00.000Z')).toBe('10:30')
    expect(mytTime('2026-12-17T23:05:00.000Z')).toBe('07:05')
  })
  it('is unavailable for null or an invalid time', () => {
    expect(mytTime(null)).toBe('unavailable')
    expect(mytTime('not a date')).toBe('unavailable')
  })
})

describe('hourlySeries', () => {
  const base = { id: 'A', name: 'A', region: 'Selangor', approxCoords: false, weather: {}, gnss: {}, alerts: [] } as unknown as SiteReport
  it('is empty for a snapshot saved before hourly data existed', () => {
    expect(hourlySeries(base)).toEqual([])
  })
  it('returns the stored points', () => {
    const pts = [{ t: '2026-12-18T07:00', rain: 0.2, temp: 25, forecast: false }]
    expect(hourlySeries({ ...base, hourly: pts })).toEqual(pts)
  })
})

describe('filterSites', () => {
  const mk = (id: string, region: string) => ({ id, name: id, region }) as unknown as SiteReport
  const sites = [mk('a', 'Cameron Highlands'), mk('b', 'Selangor'), mk('c', 'Selangor')]
  it("'All' returns every site in order", () => {
    expect(filterSites(sites, 'All').map(s => s.id)).toEqual(['a', 'b', 'c'])
  })
  it('keeps only the chosen region', () => {
    expect(filterSites(sites, 'Selangor').map(s => s.id)).toEqual(['b', 'c'])
  })
  it('gives nothing for a region no site has', () => {
    expect(filterSites(sites, 'Nowhere' as never)).toEqual([])
  })
  it('does not change the input', () => {
    const copy = [...sites]
    filterSites(sites, 'Selangor')
    expect(sites).toEqual(copy)
  })
})

describe('chartRows', () => {
  it('labels each hour HH:00 and keeps missing values as null, not 0', () => {
    const rows = chartRows([
      { t: '2026-12-18T07:00', rain: null, temp: 25.5, forecast: false },
      { t: '2026-12-18T08:00', rain: 1.2, temp: null, forecast: true },
    ])
    expect(rows).toEqual([
      { label: '07:00', rain: null, temp: 25.5, forecast: false },
      { label: '08:00', rain: 1.2, temp: null, forecast: true },
    ])
    expect(rows[0].rain).toBeNull()
  })
  it('is empty for no points', () => {
    expect(chartRows([])).toEqual([])
  })
})
