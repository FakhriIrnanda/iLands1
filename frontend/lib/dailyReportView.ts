import type { HourlyPoint, SiteReport } from './dailyReport'
import type { Region } from './stations'
import { newestFirst, type SnapshotMeta } from './snapshotId'

// Pure helpers for the Daily tab of the Reports page. No Node imports: this runs in the browser.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-12-17' -> '17 Dec 2026' */
export function prettyDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

export function groupByDate(snaps: SnapshotMeta[]): { date: string; snapshots: SnapshotMeta[] }[] {
  const out: { date: string; snapshots: SnapshotMeta[] }[] = []
  for (const s of newestFirst(snaps)) {
    const last = out[out.length - 1]
    if (last && last.date === s.date) last.snapshots.push(s)
    else out.push({ date: s.date, snapshots: [s] })
  }
  return out
}

export function pickDefault(snaps: SnapshotMeta[]): SnapshotMeta | null {
  return newestFirst(snaps)[0] ?? null
}

/** A notice to show above the report, or null when there is nothing to warn about. */
export function selectionNotice(selected: SnapshotMeta | null, todayKl: string): string | null {
  if (!selected) return 'No reports yet. The first one is built by the daily job (about 08:30 Malaysia time).'
  if (selected.date >= todayKl) return null
  return `No report has been built yet today. Showing the latest, from ${prettyDate(selected.date)}.`
}

/** 'HH:mm' in Kuala Lumpur time from an ISO instant. */
export function mytTime(iso: string | null): string {
  if (iso === null || Number.isNaN(Date.parse(iso))) return 'unavailable'
  return new Date(Date.parse(iso) + 8 * 3600 * 1000).toISOString().slice(11, 16)
}

/** Hourly points of one site; empty for snapshots saved before the hourly series existed. */
export function hourlySeries(site: SiteReport): HourlyPoint[] {
  return site.hourly ?? []
}

export function filterSites(sites: SiteReport[], region: 'All' | Region): SiteReport[] {
  return region === 'All' ? sites.slice() : sites.filter(s => s.region === region)
}

export interface ChartRow { label: string; rain: number | null; temp: number | null; forecast: boolean }

/** One chart row per hour. `t` is local 'YYYY-MM-DDTHH:00'; a missing value stays null so the chart shows a gap, not 0. */
export function chartRows(points: HourlyPoint[]): ChartRow[] {
  return points.map(p => ({ label: p.t.slice(11, 16), rain: p.rain, temp: p.temp, forecast: p.forecast }))
}
