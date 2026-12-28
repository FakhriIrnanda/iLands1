import type { Briefing } from './briefing'
import type { DailyReport } from './dailyReport'

/** Adds `why` to each level change: the reason saved with today's level. No AI here. */
export function addReasons(briefing: Briefing, today: DailyReport): Briefing {
  if (!briefing.changes) return briefing
  return { ...briefing, changes: briefing.changes.map(c => {
    const why = today.sites.find(s => s.name === c.name)?.weather.reason
    return why ? { ...c, why } : c
  }) }
}
