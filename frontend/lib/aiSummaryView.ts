import { mytTime, prettyDate } from './dailyReportView'
import { klDate } from './dailyReport'
import type { StationDef } from './stations'
import type { StationRisk, StationRiskLevel } from './stationRisk'
import type { RfFeatures } from './weatherRf'

// Browser-safe helpers for the AI Summary page.

const RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const

export interface NetworkRow {
  id: string; name: string; region: string
  level: StationRiskLevel | null; highDays: number; basis: StationRisk['basis'] | null
}

/** Highest level first, then days at High, then name. A site without a level goes last and is never read as low. */
export function networkRows(defs: Pick<StationDef, 'id' | 'name' | 'region'>[], riskMap: Record<string, StationRisk>): NetworkRow[] {
  return defs.map(d => {
    const r = riskMap[d.id]
    return { id: d.id, name: d.name, region: d.region, level: r?.level ?? null, highDays: r?.next.filter(x => x.level === 'HIGH').length ?? 0, basis: r?.basis ?? null }
  }).sort((a, b) => (b.level ? RANK[b.level] : 0) - (a.level ? RANK[a.level] : 0) || b.highDays - a.highDays || a.name.localeCompare(b.name))
}

export function regionCaveat(region: string): string | null {
  return region === 'Cameron Highlands' ? null : 'The risk model was trained on Cameron Highlands data. Treat this level as indicative only here.'
}

export function featureRows(f: RfFeatures | null): { label: string; value: string }[] {
  if (!f) return []
  return [
    { label: 'Rain, 1 day', value: `${f.r1d.toFixed(1)} mm` },
    { label: 'Rain, 3 days', value: `${f.r3d.toFixed(1)} mm` },
    { label: 'Rain, 7 days', value: `${f.r7d.toFixed(1)} mm` },
    { label: 'Soil moisture, 7 days', value: `${f.soil_7d.toFixed(2)} m³/m³` },
    { label: 'Temperature', value: `${f.temp.toFixed(1)} °C` },
    { label: 'Humidity', value: `${f.rh.toFixed(1)} %` },
  ]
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

// Score lines of the deployed model (services/ml/Model/era5_rf_model.pkl: cut_medium, cut_high). Update after retraining.
export const MODEL_CUTS = { medium: 0.2243, high: 0.4132 }

/** Where today's score sits on a bar of three equal thirds (Low, Medium, High). null = nothing honest to draw. */
export function scoreMeter(score: number | null, level: StationRiskLevel): { position: number; note: string } | null {
  if (score === null) return null                                   // backup rain rule: there is no score
  const { medium, high } = MODEL_CUTS
  const zone = score >= high ? 2 : score >= medium ? 1 : 0
  if (level !== (['LOW', 'MEDIUM', 'HIGH'] as const)[zone]) return null    // lines out of date for this model
  const [from, to] = [[0, medium], [medium, high], [high, 1]][zone]
  const position = (zone + (score - from) / (to - from)) * 100 / 3
  const d = (a: number, b: number) => (a - b).toFixed(3)
  const note = zone === 0 ? `${d(medium, score)} below the Medium line.`
    : zone === 1 ? `${d(score, medium)} above the Medium line, ${d(high, score)} below the High line.`
    : `${d(score, high)} above the High line.`
  return { position, note }
}
