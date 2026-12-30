import type { HourlyPoint, SiteReport } from './dailyReport'
import type { StationRiskLevel } from './stationRisk'
import type { Region } from './stations'
import { newestFirst, type SnapshotMeta } from './snapshotId'

// Pure helpers for the Daily tab of the Reports page. No Node imports: this runs in the browser.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-12-17' -> '17 Dec 2026' */
export function prettyDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]} ${y}`
}

/** Malaysian hours of the reports, one every 6 hours, so their recaps cover the whole day. A run every hour saves a snapshot for the AI summary; this page shows only these. */
export const REPORT_HOURS = [0, 6, 12, 18]

/** The first snapshot of each report slot (00:00 to 05:59 and so on), so a missed run is replaced by the next one. */
export function dailyReports(snaps: SnapshotMeta[]): SnapshotMeta[] {
  const first = new Map<string, SnapshotMeta>()
  for (const s of newestFirst(snaps)) {
    const slot = REPORT_HOURS.filter(h => h <= Number(s.hour)).pop()
    if (slot !== undefined) first.set(`${s.date}-${slot}`, s)       // newest first, so the earliest of the slot stays
  }
  return newestFirst(Array.from(first.values()))
}

export const KEEP_HOURLY_DAYS = 30

/** Hourly snapshots older than 30 days, to be deleted. The 6-hour reports are never in this list. */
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
  if (!selected) return 'No reports yet. Reports are made at 00:00, 06:00, 12:00 and 18:00 Malaysia time.'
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

export interface RecapHighlights {
  window: string                                                        // 'HH:mm–HH:mm'
  rained: { name: string; rainMm: number }[]                            // most rain first
  changed: { name: string; from: StationRiskLevel; to: StationRiskLevel }[]
  unknown: number                                                       // sites without complete rain figures
}

/** The short version of the recap; null for a report saved before it was recorded. */
export function recapHighlights(sites: SiteReport[]): RecapHighlights | null {
  const first = sites.find(s => s.recent)?.recent
  if (!first) return null
  return {
    window: `${first.from.slice(11, 16)}–${first.to.slice(11, 16)}`,
    rained: sites.flatMap(s => s.recent?.rainMm ? [{ name: s.name, rainMm: s.recent.rainMm }] : []).sort((a, b) => b.rainMm - a.rainMm),
    changed: sites.flatMap(s => {
      const from = s.recent?.levelBefore, to = s.weather.level
      return from && to && from !== to ? [{ name: s.name, from, to }] : []
    }),
    unknown: sites.filter(s => s.recent?.rainMm == null).length,
  }
}
