import type { DailyReport } from './dailyReport'
import type { WxRisk } from './weatherRisk'

// The calculated half of the briefing: which sites to watch and what changed level since yesterday. No AI here.

export interface Briefing {
  headline: string
  watch: { name: string; level: WxRisk; rain24Next: number | null }[]
  changes: { name: string; from: WxRisk; to: WxRisk; why?: string }[] | null      // null = no report from yesterday to compare
}

const RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const

export function yesterdayOf(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
}

export function riskHeadline(levels: (WxRisk | null)[]): string {
  const n = (l: WxRisk | null) => levels.filter(x => x === l).length
  const medium = n('MEDIUM'), none = n(null)
  return `${n('HIGH')} of ${levels.length} sites at High weather risk`
    + (medium ? `, ${medium} at Medium` : '') + (none ? `, ${none} without a level` : '')
}

export function buildBriefing(today: DailyReport, yesterday: DailyReport | null): Briefing {
  const watch = today.sites
    .flatMap(s => s.weather.level ? [{ name: s.name, level: s.weather.level, rain24Next: s.weather.forecast[0]?.rainMm ?? null }] : [])
    .sort((a, b) => RANK[b.level] - RANK[a.level] || (b.rain24Next ?? -1) - (a.rain24Next ?? -1))
    .slice(0, 3)
  const changes = yesterday && today.sites.flatMap(s => {
    const from = yesterday.sites.find(y => y.id === s.id)?.weather.level
    const to = s.weather.level
    return from && to && from !== to ? [{ name: s.name, from, to }] : []
  })
  return { headline: riskHeadline(today.sites.map(s => s.weather.level)), watch, changes }
}
