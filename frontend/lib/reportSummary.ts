// Figures and sentences calculated from the report data. Used on the page and as the only input to the AI summary.
import type { ReportStation } from './reportTypes'
import { rainAhead } from './stationRisk'

export const LEVEL_WORD = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' } as const
const RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const

const total = (d: { rain: number }[]) => Math.round(d.reduce((a, x) => a + x.rain, 0) * 10) / 10

/** The last `n` complete days before today, and the `n` before those. Today is left out because part of it is forecast. */
export function rainWindow(rain: ReportStation['rain'], today: string, n: number) {
  const past = (rain ?? []).filter(d => d.date < today)
  const days = past.slice(-n), before = past.slice(-2 * n, -n)
  if (days.length < n) return null
  return { days, total: total(days), peak: Math.max(...days.map(d => d.rain)), before: before.length === n ? total(before) : null }
}

export const sortByRisk = (stations: ReportStation[]) => [...stations].sort((a, b) =>
  (b.risk ? RANK[b.risk.level] : 0) - (a.risk ? RANK[a.risk.level] : 0) || (rainAhead(b.risk) ?? -1) - (rainAhead(a.risk) ?? -1) || a.name.localeCompare(b.name))

const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`
const named = (stations: ReportStation[], level: keyof typeof RANK) => stations.filter(s => s.risk?.level === level).map(s => s.name)

export function headline(stations: ReportStation[]) {
  const ordered = sortByRisk(stations)
  const high = named(ordered, 'HIGH'), medium = named(ordered, 'MEDIUM')
  const none = ordered.filter(s => !s.risk).map(s => s.name)
  if (none.length === stations.length) return 'Weather risk is unavailable for every station. Do not read this as low risk.'
  return `${high.length} of ${stations.length} stations are at High weather risk today${high.length ? `: ${list(high)}.` : '.'}`
    + (medium.length ? ` ${list(medium)} ${medium.length > 1 ? 'are' : 'is'} at Medium.` : '')
    + (none.length ? ` No level for ${list(none)}.` : '')
}

export function summaryFacts(stations: ReportStation[], today: string) {
  const lines = sortByRisk(stations).map(s => {
    const w = rainWindow(s.rain, today, 7)
    const level = s.risk ? `${LEVEL_WORD[s.risk.level]}${s.risk.basis === 'rain rule' ? ' (backup rain rule)' : ''}` : 'no level available'
    const ahead = rainAhead(s.risk)
    const rain = w ? `rain in the last 7 complete days ${w.total} mm${w.before === null ? '' : `, the 7 days before ${w.before} mm`}` : 'rain data unavailable'
    return `${s.name}: weather risk today ${level}; ${rain}; FORECAST rain for the next 4 days ${ahead === null ? 'unavailable' : `${ahead} mm in total`}.`
  })
  return [`Report date: ${new Date(today + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} (${today}). Number of stations: ${stations.length}.`, headline(stations), ...lines,
    'Write a short summary of the weather situation.'].join('\n')
}
