// MADE-UP ground movement data, only to preview how a live deformation feed would look. It is not a measurement,
// it never changes the weather risk, and it is off in deployed builds unless NEXT_PUBLIC_DEMO_MOVEMENT=1.
// Remove this file (and its use in the dashboard) once a real feed is connected.
export const DEMO_MOVEMENT_ENABLED = typeof process !== 'undefined' &&
  (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_DEMO_MOVEMENT === '1')

export const DEMO_FLAGGED_STATION = 'MYVA'          // this one station gets a pretend rise so the flag can be seen
export const DEMO_POINTS = 96                        // 24 hours of 15 minute samples
const STEP_MS = 15 * 60000
const GAP_POINTS = 24                                // "interrupted": the last 6 hours never arrived

export type DemoMode = 'live' | 'interrupted'
export interface DemoPoint { t: number; rate: number | null; e: number | null; n: number | null; u: number | null }

export function demoMovement(stationId: string, mode: DemoMode, now: number) {
  const end = Math.floor(now / STEP_MS) * STEP_MS
  const seed = stationId.charCodeAt(0) + stationId.charCodeAt(stationId.length - 1)
  const wave = (i: number, period: number) => Math.sin((i + seed) / period)
  const flagged = stationId === DEMO_FLAGGED_STATION
  const round = (v: number) => Math.round(v * 1000) / 1000

  const points: DemoPoint[] = Array.from({ length: DEMO_POINTS }, (_, i) => {
    const t = end - (DEMO_POINTS - 1 - i) * STEP_MS
    if (mode === 'interrupted' && i >= DEMO_POINTS - GAP_POINTS) return { t, rate: null, e: null, n: null, u: null }
    const rise = flagged && i > 56 ? ((i - 56) / 39) ** 2 : 0
    return {
      t,
      rate: round(Math.max(0, 0.28 + 0.07 * wave(i, 3) + 0.04 * wave(i, 1.3) + 2.9 * rise)),
      e: round(1.2 + 0.15 * wave(i, 5) + 2.4 * rise),
      n: round(0.6 + 0.12 * wave(i, 7) + 1.1 * rise),
      u: round(-0.4 + 0.3 * wave(i, 4) - 1.6 * rise),
    }
  })
  const last = [...points].reverse().find(p => p.rate !== null)!
  return { points, flagged, lastAt: last.t, lastRate: last.rate as number }
}
