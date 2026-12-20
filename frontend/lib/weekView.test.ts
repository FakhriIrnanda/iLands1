import { describe, it, expect } from 'vitest'
import type { DayCell, SiteWeek, WeekHistory } from './weekHistory'
import { dateRangeLabel, healthText, historyCellText, snapshotCountLabel } from './weekView'

const hist = (reported: number): WeekHistory => ({
  dates: [], reportedDates: Array.from({ length: reported }, (_, i) => `d${i}`), sites: [], highest: null, alertsTotal: 0, busiest: null, newestBuiltAt: null,
})
const cell = (over: Partial<DayCell> = {}): DayCell => ({ level: 'LOW', basis: 'risk model', feed: 'OK', alerts: 0, gapHours: 0, ...over })
const week = (over: Partial<SiteWeek> = {}): SiteWeek => ({
  id: 'A', name: 'A', region: 'Selangor', approxCoords: false, days: [], feedOkDays: 5, gapHours: 3, alerts: 0,
  gnss: { feed: 'AWAITING', lastAt: null, ageDays: null }, ...over,
})

describe('snapshotCountLabel', () => {
  it('says how many of the 7 days have a snapshot', () => {
    expect(snapshotCountLabel(hist(3))).toBe('From 3 of 7 daily snapshots')
  })
  it('says so when there are none', () => {
    expect(snapshotCountLabel(hist(0))).toBe('No daily snapshots saved for this week yet')
  })
})

describe('historyCellText', () => {
  it('shows No report for a day without a snapshot', () => {
    expect(historyCellText(null)).toEqual({ text: 'No report', level: null })
  })
  it('shows unavailable, never Low, when the level is missing', () => {
    expect(historyCellText(cell({ level: null }))).toEqual({ text: 'unavailable', level: null })
  })
  it('shows the level word', () => {
    expect(historyCellText(cell({ level: 'HIGH' }))).toEqual({ text: 'High', level: 'HIGH' })
    expect(historyCellText(cell({ level: 'MEDIUM' }))).toEqual({ text: 'Medium', level: 'MEDIUM' })
    expect(historyCellText(cell({ level: 'LOW' }))).toEqual({ text: 'Low', level: 'LOW' })
  })
})

describe('dateRangeLabel', () => {
  it('gives the range with the year at the end', () => {
    expect(dateRangeLabel(['2026-12-12', '2026-12-13', '2026-12-18'])).toBe('12 Dec to 18 Dec 2026')
  })
  it('keeps both years when the week crosses a year end', () => {
    expect(dateRangeLabel(['2026-12-27', '2027-01-02'])).toBe('27 Dec 2026 to 2 Jan 2027')
  })
  it('is empty for no dates', () => {
    expect(dateRangeLabel([])).toBe('')
  })
})

describe('healthText', () => {
  it('describes a normal site', () => {
    expect(healthText(week(), 6)).toEqual({ feed: '5 of 6 days OK', gaps: '3 h', gnss: 'Awaiting live GNSS data' })
  })
  it('does not invent numbers when no day was reported', () => {
    expect(healthText(week({ feedOkDays: 0, gapHours: 0 }), 0)).toEqual({ feed: 'No report', gaps: 'unavailable', gnss: 'Awaiting live GNSS data' })
  })
  it('shows the GNSS feed and its last record', () => {
    expect(healthText(week({ gnss: { feed: 'OFFLINE', lastAt: '2026-04-04', ageDays: 258 } }), 6).gnss).toBe('OFFLINE, last 2026-04-04')
    expect(healthText(week({ gnss: { feed: 'STALE', lastAt: null, ageDays: null } }), 6).gnss).toBe('STALE')
  })
})
