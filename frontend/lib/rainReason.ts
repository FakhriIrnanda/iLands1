import type { RainReason, StationRisk, StationRiskLevel } from './stationRisk'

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

const CHANCE_WORDS = ['only a small', 'a medium', 'a large']

/** Why the level is what it is, in plain words. Where the figures come from is said elsewhere. */
export function reasonLine(level: StationRiskLevel, r: RainReason): string {
  const word = level[0] + level.slice(1).toLowerCase()
  const chance = `there is ${r.chance === 1 && level === 'LOW' ? 'only a medium' : CHANCE_WORDS[r.chance]} chance of extreme rain in the next 24 h`
  const rain = !r.fell ? chance
    : r.eased ? `extreme rain fell in the last 24 h (${mm(r.r24h)}) but has eased`
    : `extreme rain already fell (${mm(r.r24h)} in the last 24 h)`
  const ground = r.ground ? `${r.ground === 2 ? 'a great deal' : 'a lot'} of rain has already fallen (${mm(r.r7d)} in 7 days)` : `rain over the past days is normal (${mm(r.r7d)} in 7 days)`
  const both = `${rain}${r.eased && r.fell ? ',' : ''} and ${ground}`
  if (r.holding) return `Still ${word}: conditions have eased, and a level only drops after 4 hours of lower results. Right now ${both}.`
  if (r.capped) return `Medium, not High, because this site is flat. On steeper ground it would be High: ${both}.`
  if (level === 'LOW' && r.ground) return `Low because ${rain}, although ${ground}.`
  return `${word} because ${both}.`
}

/** The small line that goes with `reasonLine`: when, and a warning when it is not real weather. */
export const levelNote = (risk: Pick<StationRisk, 'rain'>) =>
  risk.rain?.simulated ? 'Simulated scenario, not real weather.' : risk.rain ? `Updated ${hour(risk.rain.at)} MYT.` : ''

/** Which model a level came from and when, for the line under it. */
export const modelName = (risk: Pick<StationRisk, 'rain'>) =>
  risk.rain?.simulated ? 'Simulated scenario, not real weather.'
    : risk.rain ? `As of ${hour(risk.rain.at)} MYT, from the rain risk model (experimental). Updated every 2 hours. ${risk.rain.gauge
      ? `Rain already fallen: JPS gauge, last reading ${hour(risk.rain.gauge.at)}. Forecast and days ahead: ECMWF.`
      : 'All rain: ECMWF estimate (no usable JPS gauge).'}`
    : 'Today, from the risk model (experimental).'
