import type { StationRiskLevel } from './stationRisk'

interface Week { dates: string[]; sites: { id: string; days: ({ level: StationRiskLevel | null } | null)[] }[] }

/** The complete days before `today`, newest first: the level saved in that day's report beside the rain and the mean soil
 *  moisture of the day. Anything missing stays null; a day without a report is not a Low day. */
export function pastDays(week: Week, id: string, rain: { date: string; rain: number }[], soil: { t: string; v: number | null }[], today: string) {
  const site = week.sites.find(s => s.id === id)
  return week.dates.map((date, i) => {
    const hours = soil.filter(s => s.t.startsWith(date) && s.v !== null)
    return {
      date,
      level: site?.days[i]?.level ?? null,
      rain: rain.find(r => r.date === date)?.rain ?? null,
      soil: hours.length === 24 ? Math.round(hours.reduce((a, h) => a + (h.v as number), 0) / 24 * 100) / 100 : null,
    }
  }).filter(r => r.date < today).reverse()
}
