import type { StationRiskLevel } from './stationRisk'

// What happened in the 6 whole hours before a report. Pure: no fetch, no Date.now().
// All times are Malaysian local time, 'YYYY-MM-DDTHH:00'; hour t holds the rain of the hour before t.

export const RECAP_HOURS = 6

export interface Recap {
  from: string; to: string
  hours: { t: string; rainMm: number | null }[]
  rainMm: number | null                   // total; null when an hour is missing
  source: 'JPS gauge' | 'ECMWF'
  readTo?: string                         // set when the gauge had not yet reported the whole last hour
  levelBefore: StationRiskLevel | null    // level in force at `from`
  levelPeak: StationRiskLevel | null      // highest level from then to the report
}

export interface RecapInput {
  model: { t: string; rain: number | null }[]                  // ECMWF hours up to now
  gauge: Record<string, number> | null                         // gauge hours, only when the level used this gauge
  steps: { t: string; level: StationRiskLevel | null }[] | null
  gaugeAt?: string                                             // newest gauge reading
}

const RANK = { LOW: 0, MEDIUM: 1, HIGH: 2 }
const HOUR = 3600_000
const iso = (t: number) => new Date(t).toISOString().slice(0, 16)

export function recapOf(now: Date, { model, gauge, steps, gaugeAt }: RecapInput): Recap {
  const end = Math.floor((now.getTime() + 8 * HOUR) / HOUR) * HOUR
  const times = Array.from({ length: RECAP_HOURS }, (_, i) => iso(end - (RECAP_HOURS - 1 - i) * HOUR))
  const from = iso(end - RECAP_HOURS * HOUR), to = iso(end)
  const measured = !!gauge && times.every(t => gauge[t] !== undefined)         // never a mix of the two sources
  const hours = times.map(t => ({ t, rainMm: measured ? gauge![t] : model.find(h => h.t === t)?.rain ?? null }))
  const known = hours.every(h => h.rainMm !== null)

  const before = [...(steps ?? [])].reverse().find(s => s.t <= from)
  const since = (steps ?? []).filter(s => s.t >= (before?.t ?? from) && s.t <= to).flatMap(s => s.level ? [s.level] : [])

  return {
    from, to, hours,
    rainMm: known ? Math.round(hours.reduce((a, h) => a + h.rainMm!, 0) * 10) / 10 : null,
    source: measured ? 'JPS gauge' : 'ECMWF',
    ...(measured && gaugeAt && gaugeAt < to ? { readTo: gaugeAt } : {}),
    levelBefore: before?.level ?? null,
    levelPeak: since.length ? since.reduce((a, b) => RANK[b] > RANK[a] ? b : a) : null,
  }
}
