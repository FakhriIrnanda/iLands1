import type { WxRisk } from './weatherRisk'
import { LEVEL_WORD } from './reportSummary'
import { prettyDate } from './dailyReportView'
import type { DayCell, SiteWeek, WeekHistory } from './weekHistory'

// Wording for the Weekly tab's history tables. Pure: no Node imports.

export function snapshotCountLabel(h: WeekHistory): string {
  return h.reportedDates.length === 0
    ? 'No daily snapshots saved for this week yet'
    : `From ${h.reportedDates.length} of 7 daily snapshots`
}

export function historyCellText(c: DayCell | null): { text: 'No report' | 'unavailable' | 'High' | 'Medium' | 'Low'; level: WxRisk | null } {
  if (!c) return { text: 'No report', level: null }
  if (!c.level) return { text: 'unavailable', level: null }
  return { text: LEVEL_WORD[c.level], level: c.level }
}

/** '12 Dec to 18 Dec 2026'; both years are written when the range crosses a year end. */
export function dateRangeLabel(dates: string[]): string {
  if (dates.length === 0) return ''
  const first = dates[0], last = dates[dates.length - 1]
  const [a, b] = [prettyDate(first), prettyDate(last)]
  return first.slice(0, 4) === last.slice(0, 4) ? `${a.slice(0, -5)} to ${b}` : `${a} to ${b}`
}

export function healthText(s: SiteWeek, reported: number): { feed: string; gaps: string; gnss: string } {
  const gnss = s.gnss.feed === 'AWAITING' ? 'Awaiting live GNSS data' : s.gnss.lastAt ? `${s.gnss.feed}, last ${s.gnss.lastAt}` : s.gnss.feed
  return reported === 0
    ? { feed: 'No report', gaps: 'unavailable', gnss }
    : { feed: `${s.feedOkDays} of ${reported} days OK`, gaps: `${s.gapHours} h`, gnss }
}
