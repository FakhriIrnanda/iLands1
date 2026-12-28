// Figures for the "when is the rain" cards. A missing hour is never counted as dry, and a total with gaps is unavailable.
export const DRY_BELOW_MM = 0.1
export const OUTLOOK_HOURS = 72

interface Hour { t: string; rain: number | null }

/** Total of the first `n` hours in mm, or null when any of them is missing. */
export function rainTotal(hours: Hour[], n: number): number | null {
  const part = hours.slice(0, n)
  if (n <= 0 || part.length < n || part.some(h => h.rain === null)) return null
  return Math.round(part.reduce((a, h) => a + (h.rain as number), 0) * 10) / 10
}

export function rainOutlook(forecast: Hour[]) {
  const next = forecast.slice(0, OUTLOOK_HOURS)
  const wet = (n: number) => next.slice(0, n).filter(h => h.rain !== null && h.rain >= DRY_BELOW_MM).length

  let peak: { t: string; rain: number } | null = null
  let run = 0
  const dry: { hours: number; from: string | null } = { hours: 0, from: null }
  next.forEach((h, i) => {
    if (h.rain !== null && h.rain >= DRY_BELOW_MM && (!peak || h.rain > peak.rain)) peak = { t: h.t, rain: h.rain }
    run = h.rain !== null && h.rain < DRY_BELOW_MM ? run + 1 : 0
    if (run > dry.hours) { dry.hours = run; dry.from = next[i - run + 1].t }
  })

  return {
    peak: peak as { t: string; rain: number } | null,
    next24: { total: rainTotal(next, 24), wetHours: wet(24) },
    all: { total: rainTotal(next, OUTLOOK_HOURS), wetHours: wet(OUTLOOK_HOURS) },
    dry,
    missing: OUTLOOK_HOURS - next.filter(h => h.rain !== null).length,
  }
}

/** Heaviest hour and wettest 3 hours in a row within one calendar day, each with the hour it starts.
 *  Both are null unless all 24 hours of the day are there. */
export function dayRain(hours: Hour[], date: string): { max1h: { mm: number; t: string } | null; max3h: { mm: number; t: string } | null } {
  const day = hours.filter(h => h.t.startsWith(date))
  if (day.length < 24 || day.some(h => h.rain === null)) return { max1h: null, max3h: null }
  const best = (n: number) => day.slice(0, day.length - n + 1)
    .map((h, i) => ({ mm: rainTotal(day.slice(i), n) as number, t: h.t }))
    .reduce((a, b) => (b.mm > a.mm ? b : a))
  return { max1h: best(1), max3h: best(3) }
}

/** JPS rainfall intensity class for the rain of one hour (mm). It describes the rain, it is not a landslide warning.
 *  Classes as published on publicinfobanjir.water.gov.my: Light 1-10, Moderate 11-30, Heavy 31-60, Very Heavy > 60. */
export function jpsCategory(mm: number): 'Light' | 'Moderate' | 'Heavy' | 'Very heavy' | null {
  return mm > 60 ? 'Very heavy' : mm > 30 ? 'Heavy' : mm > 10 ? 'Moderate' : mm >= 1 ? 'Light' : null
}
