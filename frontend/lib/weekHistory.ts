import type { DailyReport, Feed, SiteReport } from './dailyReport'
import type { WxRisk } from './weatherRisk'

// Turns saved daily reports into a 7-day history for the Weekly tab. Pure: no Node imports, safe in the browser.
// A day with no snapshot is a null cell ("No report"), never a low level.

export interface DayCell { level: WxRisk | null; basis: 'risk model' | 'rain rule' | null; feed: Feed; alerts: number; gapHours: number }

export interface SiteWeek {
  id: string; name: string; region: string; approxCoords: boolean
  days: (DayCell | null)[]            // aligned with WeekHistory.dates; null = no snapshot that day
  feedOkDays: number                  // days whose weather feed was OK
  gapHours: number                    // missing weather hours, summed over days whose weather feed was not OFFLINE
  alerts: number                      // alerts raised, summed over the days
  gnss: SiteReport['gnss']            // from the newest snapshot
}

export interface WeekHistory {
  dates: string[]                     // 7 Kuala Lumpur dates, oldest first, ending today
  reportedDates: string[]             // those dates that have a snapshot
  sites: SiteWeek[]                   // sites of the newest snapshot, in its order; [] when there are none
  highest: WxRisk | null              // highest non-null level in the whole table
  alertsTotal: number
  busiest: { names: string[]; alerts: number } | null   // sites with the most alerts; null when there are none
  newestBuiltAt: string | null        // generatedAt of the newest snapshot
}

const DAY_MS = 86400000
const RANK: Record<WxRisk, number> = { LOW: 1, MEDIUM: 2, HIGH: 3 }

/** The 7 'YYYY-MM-DD' dates ending at `todayKl`, oldest first. Plain UTC date arithmetic, so no timezone surprises. */
export function weekDates(todayKl: string): string[] {
  const [y, m, d] = todayKl.split('-').map(Number)
  const end = Date.UTC(y, m - 1, d)
  return Array.from({ length: 7 }, (_, i) => new Date(end - (6 - i) * DAY_MS).toISOString().slice(0, 10))
}

export function buildWeekHistory(reports: DailyReport[], todayKl: string): WeekHistory {
  const dates = weekDates(todayKl)
  const byDate = new Map<string, DailyReport>()
  for (const r of reports) {
    if (!dates.includes(r.date)) continue
    const have = byDate.get(r.date)
    if (!have || Date.parse(r.generatedAt) > Date.parse(have.generatedAt)) byDate.set(r.date, r)
  }
  const reportedDates = dates.filter(d => byDate.has(d))
  const newest = reportedDates.length ? byDate.get(reportedDates[reportedDates.length - 1])! : null

  let highest: WxRisk | null = null
  const sites: SiteWeek[] = (newest?.sites ?? []).map(base => {
    const days = dates.map(d => {
      const s = byDate.get(d)?.sites.find(x => x.id === base.id)
      if (!s) return null
      return { level: s.weather.level, basis: s.weather.basis, feed: s.weather.feed, alerts: s.alerts.length, gapHours: s.weather.gapHours } as DayCell
    })
    for (const c of days) if (c?.level && (!highest || RANK[c.level] > RANK[highest])) highest = c.level
    const seen = days.filter((c): c is DayCell => c !== null)
    return {
      id: base.id, name: base.name, region: base.region, approxCoords: base.approxCoords, days,
      feedOkDays: seen.filter(c => c.feed === 'OK').length,
      gapHours: seen.filter(c => c.feed !== 'OFFLINE').reduce((n, c) => n + c.gapHours, 0),
      alerts: seen.reduce((n, c) => n + c.alerts, 0),
      gnss: base.gnss,
    }
  })

  const alertsTotal = sites.reduce((n, s) => n + s.alerts, 0)
  const most = Math.max(0, ...sites.map(s => s.alerts))
  return {
    dates, reportedDates, sites, highest, alertsTotal,
    busiest: most > 0 ? { names: sites.filter(s => s.alerts === most).map(s => s.name), alerts: most } : null,
    newestBuiltAt: newest?.generatedAt ?? null,
  }
}
