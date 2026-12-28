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

/** Malaysian hours of the four daily reports. A run every hour saves a snapshot for the AI summary; this page shows only these. */
export const REPORT_HOURS = [1, 7, 13, 19]

/** The first snapshot of each report slot (01:00 to 06:59 and so on), so a missed run is replaced by the next one. */
export function dailyReports(snaps: SnapshotMeta[]): SnapshotMeta[] {
  const first = new Map<string, SnapshotMeta>()
  for (const s of newestFirst(snaps)) {
    const slot = REPORT_HOURS.filter(h => h <= Number(s.hour)).pop()
    if (slot !== undefined) first.set(`${s.date}-${slot}`, s)       // newest first, so the earliest of the slot stays
  }
  return newestFirst(Array.from(first.values()))
}

export const KEEP_HOURLY_DAYS = 30

/** Hourly snapshots older than 30 days, to be deleted. The four daily reports are never in this list. */
export function expiredSnapshots(snaps: SnapshotMeta[], todayKl: string): SnapshotMeta[] {
  const oldest = new Date(Date.parse(`${todayKl}T00:00:00Z`) - KEEP_HOURLY_DAYS * 86400000).toISOString().slice(0, 10)
  const keep = new Set(dailyReports(snaps).map(s => s.id))
  return snaps.filter(s => s.date < oldest && !keep.has(s.id))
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
  if (!selected) return 'No reports yet. Reports are made at 01:00, 07:00, 13:00 and 19:00 Malaysia time.'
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
