import { mytTime, prettyDate } from './dailyReportView'
import { klDate } from './dailyReport'
import type { StationDef } from './stations'
import { rainAhead, type StationRisk, type StationRiskLevel } from './stationRisk'
import { riskHeadline, type Briefing } from './briefing'

// Browser-safe helpers for the AI Summary page.

const RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const

export interface NetworkRow {
  id: string; name: string; region: string
  level: StationRiskLevel | null; rainAhead: number | null; basis: StationRisk['basis'] | null
}

/** Highest level first, then most rain forecast, then name. A site without a level goes last and is never read as low. */
export function networkRows(defs: Pick<StationDef, 'id' | 'name' | 'region'>[], riskMap: Record<string, StationRisk>): NetworkRow[] {
  return defs.map(d => {
    const r = riskMap[d.id]
    return { id: d.id, name: d.name, region: d.region, level: r?.level ?? null, rainAhead: rainAhead(r), basis: r?.basis ?? null }
  }).sort((a, b) => (b.level ? RANK[b.level] : 0) - (a.level ? RANK[a.level] : 0) || (b.rainAhead ?? -1) - (a.rainAhead ?? -1) || a.name.localeCompare(b.name))
}

type Defs = Parameters<typeof networkRows>[0]

/** What the weather risk says right now. null while no level has arrived: that is not the same as "no High". */
export function weatherNow(defs: Defs, riskMap: Record<string, StationRisk>) {
  const rows = networkRows(defs, riskMap)
  if (!rows.some(r => r.level)) return null
  return { high: rows.filter(r => r.level === 'HIGH'), medium: rows.filter(r => r.level === 'MEDIUM').length, missing: rows.filter(r => !r.level).length }
}

/** The current headline when the saved briefing no longer matches the live levels, otherwise null. */
export function briefingDrift(saved: Briefing, defs: Defs, riskMap: Record<string, StationRisk>): string | null {
  if (!weatherNow(defs, riskMap)) return null
  const now = riskHeadline(defs.map(d => riskMap[d.id]?.level ?? null))
  const moved = saved.watch.some(w => { const d = defs.find(x => x.name === w.name); return d && riskMap[d.id]?.level !== w.level })
  return moved || now !== saved.headline ? now : null
}

/** Where the live weather and levels come from, and when they were checked. */
export function sourceLine(checkedAt: string | null): string {
  return 'ECMWF weather model data (via Open-Meteo); the level now uses JPS gauge rain where one is usable.' + (checkedAt ? ` Checked ${mytTime(checkedAt)} MYT.` : '')
}

/** The last 30 ground movement records; a missing value stays missing. */
export function gnssBars(rows: { date: string; h_vel: number | null }[]) {
  return rows.slice(-30).map(r => ({ date: r.date, label: r.date.slice(5), v: r.h_vel ?? null }))
}

export function summaryCard(s: { id: string | null; builtAt: string | null; text: string | null; note: string }) {
  return {
    text: s.text,
    builtLabel: s.builtAt ? `Built ${prettyDate(klDate(new Date(s.builtAt)))}, ${mytTime(s.builtAt)} MYT` : null,
    notice: s.text ? null : s.note,
  }
}
