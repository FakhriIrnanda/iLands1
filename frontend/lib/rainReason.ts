import type { RainReason, StationRisk } from './stationRisk'

// Words for the rain-based level. Safe in the browser.

const CHANCE = ['Small', 'Medium', 'Large'], FALLEN = ['Normal', 'High', 'Very high']
const mm = (v: number) => `${v.toFixed(0)} mm`
const hour = (t: string) => t.slice(11, 16)

/** The parts of the level, in words. */
export function reasonRows(r: RainReason): { label: string; value: string; detail: string }[] {
  return [
    {
      label: 'Extreme rain, next 24 h', value: r.fell ? (r.eased ? 'Fell, now easing' : 'Already fell') : `${CHANCE[r.chance]} chance`,
      detail: `${mm(r.r24h)} fell in the last 24 h (${mm(r.r6h)} in the last 6 h), ${mm(r.forecast)} forecast for the next 24 h on average across the region (forecast issued a day earlier). Extreme here means ${mm(r.extreme)} or more in 24 h.${r.eased ? ' Too little fell in the last 6 h to keep the site at High.' : ''}`,
    },
    {
      label: 'Rain already fallen', value: FALLEN[r.ground],
      detail: `${mm(r.faded)} still counts, because rain counts half after 3 days (high from ${mm(r.wet[0])}, very high from ${mm(r.wet[1])}). In full: ${mm(r.r7d)} in 7 days, ${mm(r.r30d)} in 30 days.`,
    },
    {
      label: 'Slope', value: `${r.slope.toFixed(0)}°`,
      detail: `Steep ground within 300 m, from a 30 m elevation model that includes trees and buildings. Sites under 15° stop at Medium.${r.capped ? ' Rain alone would make this High.' : ''}`,
    },
  ]
}

/** One line under the level: why it is what it is. */
export function reasonLine(r: RainReason): string {
  const rain = r.fell ? `${mm(r.r24h)} fell in the last 24 h${r.eased ? ' but the rain has eased' : ''}` : `${CHANCE[r.chance].toLowerCase()} chance of extreme rain in the next 24 h`
  const ground = r.ground ? `rain over the past days is ${FALLEN[r.ground].toLowerCase()} (${mm(r.r7d)} in 7 days)` : 'rain over the past days is not unusual'
  return `${rain[0].toUpperCase()}${rain.slice(1)}, and ${ground}.${r.holding ? ' Easing: the level drops if the next step is lower too.' : ''}${r.capped ? ' Held at Medium because the ground is flat.' : ''}`
}

/** Which model a level came from and when, for the line under it. */
export const modelName = (risk: Pick<StationRisk, 'rain'>) =>
  risk.rain?.simulated ? 'Simulated scenario, not real weather.'
    : risk.rain ? `As of ${hour(risk.rain.at)} MYT, from the rain risk model (experimental). Updated every 3 hours.`
    : 'Today, from the risk model (experimental).'
